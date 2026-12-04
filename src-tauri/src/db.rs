use std::sync::Mutex;
use rusqlite::Connection;
use tauri::Manager;

// 薄封装：持有一个 SQLite 连接（用 Mutex 保证 Sync，供 Tauri State 共享）
pub struct Db(pub Mutex<Connection>);

/// 当前结构版本。加列 / 建索引 / 数据清洗都必须 +1，并在 migrate 里加一个 if 块。
const SCHEMA_VERSION: i32 = 2;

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
}
