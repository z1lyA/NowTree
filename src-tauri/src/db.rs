use std::sync::Mutex;
use rusqlite::Connection;
use tauri::Manager;

// 薄封装：持有一个 SQLite 连接（用 Mutex 保证 Sync，供 Tauri State 共享）
pub struct Db(pub Mutex<Connection>);

/// 当前结构版本。加列 / 建索引 / 数据清洗都必须 +1，并在 migrate 里加一个 if 块。
const SCHEMA_VERSION: i32 = 6;

/// 幂等补列：先查 PRAGMA table_info，缺了才 ALTER。
/// 不用 `let _ = ALTER` —— 那会把"磁盘坏了"和"列已存在"混为一谈。
fn ensure_column(conn: &Connection, table: &str, col: &str, ddl: &str) -> Result<(), String> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    while let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let name: String = row.get(1).map_err(|e| e.to_string())?;
        if name == col {
            return Ok(());
        }
    }
    conn.execute(ddl, []).map_err(|e| e.to_string())?;
    Ok(())
}

/// 0.1.19：为历史数据补 sync_id（未来多端同步需要稳定全局唯一 ID）。
/// 仅对 sync_id IS NULL 的行补，已是 UUID 的不动；一行一个独立 UUID。
fn backfill_sync_id(conn: &Connection) -> Result<(), String> {
    let ids: Vec<i64> = {
        let mut stmt = conn
            .prepare("SELECT id FROM transactions WHERE sync_id IS NULL")
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())?;
        let mut v = Vec::new();
        for r in rows {
            v.push(r.map_err(|e| e.to_string())?);
        }
        v
    };
    for id in ids {
        let sid = uuid::Uuid::new_v4().to_string();
        conn.execute(
            "UPDATE transactions SET sync_id = ?1 WHERE id = ?2",
            (&sid, id),
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// 版本化迁移管线：通过 PRAGMA user_version 追踪结构版本，只执行高于当前版本的步骤。
pub fn migrate(conn: &Connection) -> Result<(), String> {
    let v: i32 = conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if v < 1 {
        // 基线结构：新库建全表；老库 CREATE TABLE IF NOT EXISTS 是空操作，靠 ensure_column 补齐。
        conn.execute_batch(include_str!("schema.sql"))
            .map_err(|e| e.to_string())?;
        for (col, ddl) in [
            ("reminder_time", "ALTER TABLE transactions ADD COLUMN reminder_time TEXT"),
            ("reminder_done", "ALTER TABLE transactions ADD COLUMN reminder_done INTEGER NOT NULL DEFAULT 0"),
            ("time_slot", "ALTER TABLE transactions ADD COLUMN time_slot TEXT NOT NULL DEFAULT 'none'"),
            ("sync_id", "ALTER TABLE transactions ADD COLUMN sync_id TEXT"),
            ("deleted_at", "ALTER TABLE transactions ADD COLUMN deleted_at TEXT"),
            ("wait_auto_next", "ALTER TABLE transactions ADD COLUMN wait_auto_next INTEGER NOT NULL DEFAULT 0"),
        ] {
            ensure_column(conn, "transactions", col, ddl)?;
        }
        backfill_sync_id(conn)?;
    }

    if v < 2 {
        // 数据清洗：声称"具体日期"却没有日期 → 视为"无时间要求"（见 G9）
        conn.execute(
            "UPDATE transactions SET deadline_type = 'none', deadline_date = NULL \
             WHERE deadline_type = 'date' AND (deadline_date IS NULL OR deadline_date = '')",
            [],
        )
        .map_err(|e| e.to_string())?;
    }

    if v < 3 {
        // 1.1.11（留存）：新增 archived_at 列与索引；取消回收站后，
        // 把老库中「已完成且软删」（原一键清理）自动抢救为已归档进入历史，
        // 其余未完成的软删垃圾物理清除，并在迁移末尾 VACUUM 回收空闲页。
        ensure_column(
            conn,
            "transactions",
            "archived_at",
            "ALTER TABLE transactions ADD COLUMN archived_at TEXT",
        )?;
        conn.execute_batch(
            "CREATE INDEX IF NOT EXISTS idx_tx_completed_time ON transactions(completed_time); \
             CREATE INDEX IF NOT EXISTS idx_tx_archived_at ON transactions(archived_at);",
        )
        .map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE transactions \
             SET deleted = 0, \
                 archived_at = COALESCE(archived_at, deleted_at, completed_time, updated_time, created_time), \
                 deleted_at = NULL \
             WHERE deleted = 1 AND status = 'completed'",
            [],
        )
        .map_err(|e| e.to_string())?;
        // 关键：老库里可能存在「父 Project 未完成且 deleted=1，但子任务已完成（刚被抢救）或未软删」的情况。
        // 若直接 DELETE deleted=1 会因外键约束（parent_id -> transactions.id）失败。
        // 先解除所有指向待删行的 parent_id 引用；已完成子任务顺便将 category 落为 'project' 保留历史类别语义。
        conn.execute(
            "UPDATE transactions \
             SET category = CASE WHEN status = 'completed' THEN 'project' ELSE category END, \
                 parent_id = NULL \
             WHERE parent_id IN (SELECT id FROM transactions WHERE deleted = 1)",
            [],
        )
        .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM transactions WHERE deleted = 1", [])
            .map_err(|e| e.to_string())?;
        // 仅在真正做了老数据清理后回收空闲页；失败不阻断启动（如内存库或特殊只读态）
        let _ = conn.execute_batch("VACUUM;");
    }

    if v < 4 {
        // 1.3.0（习惯 + Next 独立排序）：新增 repeat_rule / next_due_date / repeat_skips / next_order_index；
        // 同时将历史遗留 category='habit' 迁移为 category='next_action' + repeat_rule='daily'，保留全部数据。
        for (col, ddl) in [
            ("repeat_rule", "ALTER TABLE transactions ADD COLUMN repeat_rule TEXT"),
            ("next_due_date", "ALTER TABLE transactions ADD COLUMN next_due_date TEXT"),
            ("repeat_skips", "ALTER TABLE transactions ADD COLUMN repeat_skips TEXT"),
            ("next_order_index", "ALTER TABLE transactions ADD COLUMN next_order_index INTEGER"),
        ] {
            ensure_column(conn, "transactions", col, ddl)?;
        }
        conn.execute(
            "UPDATE transactions \
             SET category = 'next_action', \
                 repeat_rule = COALESCE(repeat_rule, 'daily'), \
                 next_due_date = CASE WHEN status = 'active' THEN COALESCE(next_due_date, date('now', 'localtime')) ELSE next_due_date END \
             WHERE category = 'habit'",
            [],
        )
        .map_err(|e| e.to_string())?;
    }

    if v < 5 {
        // 1.4.0（统计）：新增 converted_at，记录 Inbox → 正式事务的转换时间，供「灵感转化」统计。
        // 刻意不回填：旧行用 updated_time 推算会随任何编辑漂移，宁可缺省为 NULL。
        ensure_column(
            conn,
            "transactions",
            "converted_at",
            "ALTER TABLE transactions ADD COLUMN converted_at TEXT",
        )?;
    }

    if v < 6 {
        // 1.8.0（Dates -> Countdowns）：新增独立 countdowns 表，幂等建表，零影响 transactions。
        conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS countdowns (
               id                 INTEGER PRIMARY KEY AUTOINCREMENT,
               sync_id            TEXT,
               title              TEXT    NOT NULL,
               note               TEXT,
               target_date        TEXT    NOT NULL,
               mode               TEXT    NOT NULL DEFAULT 'countdown',
               repeat_type        TEXT    NOT NULL DEFAULT 'none',
               category           TEXT    NOT NULL DEFAULT 'other',
               pinned             INTEGER NOT NULL DEFAULT 0,
               order_index        INTEGER,
               remind_days_before INTEGER,
               remind_time        TEXT,
               remind_last_key    TEXT,
               created_time       TEXT    NOT NULL,
               updated_time       TEXT
             );
             CREATE INDEX IF NOT EXISTS idx_countdowns_pinned_order ON countdowns(pinned DESC, order_index ASC, id ASC);",
        )
        .map_err(|e| e.to_string())?;
    }

    if v < SCHEMA_VERSION {
        conn.pragma_update(None, "user_version", &SCHEMA_VERSION)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

impl Db {
    pub fn new(handle: &tauri::AppHandle) -> Result<Self, String> {
        let path = handle
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("nowtree.sqlite");
        // 确保父目录存在
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let conn = Connection::open(&path).map_err(|e| e.to_string())?;
        // 并发保护：dev 与 release exe 共享同一 DB 文件，rusqlite 默认无 busy 超时，
        // 双开时并发写会立刻抛 "database is locked" 导致清空/移动/软删偶发失败。
        // 设为等待而非立即报错，避免这类间歇性写锁错误。
        let _ = conn.execute_batch("PRAGMA busy_timeout = 3000;");
        Ok(Db(Mutex::new(conn)))
    }

    // 启动期执行版本化迁移管线
    pub fn init(&self) -> Result<(), String> {
        let conn = self.0.lock().unwrap_or_else(|e| e.into_inner());
        migrate(&conn)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrate_fresh_db_sets_version_and_is_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        migrate(&conn).unwrap();
        let v: i32 = conn
            .pragma_query_value(None, "user_version", |r| r.get(0))
            .unwrap();
        assert_eq!(v, SCHEMA_VERSION);
        // 第二次执行应幂等通过
        migrate(&conn).unwrap();
    }

    #[test]
    fn migrate_cleans_empty_date_deadlines() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("schema.sql")).unwrap();
        conn.execute(
            "INSERT INTO transactions (title, deadline_type, deadline_date, created_time, updated_time) \
             VALUES ('脏数据', 'date', '', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
            [],
        )
        .unwrap();

        migrate(&conn).unwrap();

        let (dt, dd): (String, Option<String>) = conn
            .query_row(
                "SELECT deadline_type, deadline_date FROM transactions WHERE title = '脏数据'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(dt, "none");
        assert_eq!(dd, None);
    }

    #[test]
    fn migrate_v3_rescues_completed_deleted_and_purges_uncompleted_deleted() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(include_str!("schema.sql")).unwrap();
        conn.pragma_update(None, "user_version", &2).unwrap();

        // 模拟老库：一条已完成软删（原一键清理），一条未完成软删（普通垃圾），一条正常活跃
        conn.execute(
            "INSERT INTO transactions (title, status, deleted, deleted_at, completed_time, created_time, updated_time) \
             VALUES ('已做完的老任务', 'completed', 1, '2026-11-01T10:00:00Z', '2026-11-01T09:00:00Z', '2026-11-01T08:00:00Z', '2026-11-01T10:00:00Z')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO transactions (title, status, deleted, deleted_at, created_time, updated_time) \
             VALUES ('丢进回收站的草稿', 'active', 1, '2026-11-02T10:00:00Z', '2026-11-02T08:00:00Z', '2026-11-02T10:00:00Z')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO transactions (title, status, deleted, created_time, updated_time) \
             VALUES ('正常活跃任务', 'active', 0, '2026-11-03T08:00:00Z', '2026-11-03T08:00:00Z')",
            [],
        )
        .unwrap();

        migrate(&conn).unwrap();

        // 已完成软删应被抢救为 deleted=0 + archived_at 非空
        let (del, arch): (i64, Option<String>) = conn
            .query_row(
                "SELECT deleted, archived_at FROM transactions WHERE title = '已做完的老任务'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(del, 0);
        assert_eq!(arch.as_deref(), Some("2026-11-01T10:00:00Z"));

        // 未完成软删应被物理清除
        let trash_cnt: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM transactions WHERE title = '丢进回收站的草稿'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(trash_cnt, 0);

        // 正常活跃任务不受影响
        let active_cnt: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM transactions WHERE title = '正常活跃任务' AND archived_at IS NULL",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(active_cnt, 1);
    }

    #[test]
    fn migrate_v3_handles_foreign_key_when_deleted_parent_has_rescued_child() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        conn.execute_batch(include_str!("schema.sql")).unwrap();
        conn.pragma_update(None, "user_version", &2).unwrap();

        // 父 Project 未完成且软删；子任务已完成且软删（将被抢救），parent_id 指向该父
        conn.execute(
            "INSERT INTO transactions (id, title, category, status, deleted, deleted_at, created_time, updated_time) \
             VALUES (10, '弃坑项目', 'project', 'active', 1, '2026-11-01T10:00:00Z', '2026-11-01T08:00:00Z', '2026-11-01T10:00:00Z')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO transactions (id, title, category, status, parent_id, deleted, deleted_at, completed_time, created_time, updated_time) \
             VALUES (11, '已完成子任务', 'next_action', 'completed', 10, 1, '2026-11-01T09:30:00Z', '2026-11-01T09:00:00Z', '2026-11-01T08:00:00Z', '2026-11-01T09:30:00Z')",
            [],
        )
        .unwrap();

        migrate(&conn).unwrap();

        // 父应已物理删除
        let parent_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions WHERE id = 10", [], |r| r.get(0))
            .unwrap();
        assert_eq!(parent_cnt, 0);

        // 子任务被抢救：deleted=0、parent_id=NULL、category='project'、archived_at 非空
        let (del, pid, cat, arch): (i64, Option<i64>, Option<String>, Option<String>) = conn
            .query_row(
                "SELECT deleted, parent_id, category, archived_at FROM transactions WHERE id = 11",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(del, 0);
        assert_eq!(pid, None);
        assert_eq!(cat.as_deref(), Some("project"));
        assert!(arch.is_some());
    }

    #[test]
    fn migrate_v5_adds_converted_at_without_backfill() {
        // 模拟 1.3.x 的老库：user_version = 4，表里没有 converted_at
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE transactions (id INTEGER PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL, created_time TEXT NOT NULL, updated_time TEXT);
             INSERT INTO transactions (title, status, created_time, updated_time) VALUES ('老数据', 'active', '2026-11-01T08:00:00Z', '2026-11-05T08:00:00Z');",
        )
        .unwrap();
        conn.pragma_update(None, "user_version", &4).unwrap();

        migrate(&conn).unwrap();

        // 列已补上，老行刻意保持 NULL（不拿 updated_time 回填）
        let v: Option<String> = conn
            .query_row("SELECT converted_at FROM transactions WHERE title = '老数据'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(v, None);
        let ver: i32 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(ver, SCHEMA_VERSION);
        // 幂等
        migrate(&conn).unwrap();
    }

    #[test]
    fn migrate_v6_adds_countdowns_table_without_affecting_transactions() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE transactions (id INTEGER PRIMARY KEY, title TEXT NOT NULL, status TEXT NOT NULL, created_time TEXT NOT NULL, updated_time TEXT);
             INSERT INTO transactions (title, status, created_time) VALUES ('旧事务', 'active', '2026-12-01T08:00:00Z');",
        )
        .unwrap();
        conn.pragma_update(None, "user_version", &5).unwrap();

        migrate(&conn).unwrap();

        let tx_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions WHERE title = '旧事务'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(tx_cnt, 1);

        let cd_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM countdowns", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cd_cnt, 0);

        let ver: i32 = conn.pragma_query_value(None, "user_version", |r| r.get(0)).unwrap();
        assert_eq!(ver, SCHEMA_VERSION);
        migrate(&conn).unwrap();
    }
}
