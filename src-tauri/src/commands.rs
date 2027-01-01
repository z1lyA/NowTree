use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;
use tauri::Manager;
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::DialogExt;

use crate::db::Db;
use crate::models::Transaction;

// ---- 入参 DTO ----

#[derive(Debug, Deserialize)]
pub struct TransactionQuery {
    pub status: Option<String>,
    pub category: Option<Option<String>>,
    pub parent_id: Option<Option<i64>>,
}

#[derive(Debug, Deserialize)]
pub struct NewTransactionInput {
    pub title: String,
    pub note: Option<String>,
    pub category: Option<String>,
    pub status: Option<String>,
    pub deadline_type: Option<String>,
    pub deadline_date: Option<String>,
    pub priority: Option<i64>,
    pub reminder_time: Option<String>,
    pub parent_id: Option<i64>,
    pub time_slot: Option<String>,
    pub sync_id: Option<String>, // 0.1.19：可前端带；缺省时后端生成 UUID
    pub completed_time: Option<String>,
    pub archived_at: Option<String>,
    pub repeat_rule: Option<String>,
    pub next_due_date: Option<String>,
    pub repeat_skips: Option<String>,
    pub next_order_index: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct PatchInput {
    pub title: Option<String>,
    pub note: Option<String>,
    pub category: Option<String>,
    pub status: Option<String>,
    pub deadline_type: Option<String>,
    pub deadline_date: Option<String>,
    pub priority: Option<i64>,
    pub parent_id: Option<i64>,
    // 清空父事务：传 true 时把 parent_id 置 NULL（脱离 Project）。
    // 注意：JSON 下 Option<Option<i64>> 无法表达 Some(None)，故用独立布尔标志。
    pub clear_parent: Option<bool>,
    // 清空提醒：传 true 时把 reminder_time 置 NULL。
    // 注意：JSON 下 Option<Option<String>> 无法表达 Some(None)，故用独立布尔标志（同 clear_parent）。
    pub clear_reminder: Option<bool>,
    // 清空备注：传 true 时把 note 置 NULL（与 clear_reminder 同一范式；
    // 否则 JSON 里 note=null 会被反序列化为 None，导致「不更新该列」而清不掉）。
    pub clear_note: Option<bool>,
    // 清空完成时间：传 true 时把 completed_time 置 NULL（与 clear_note 同一范式）。
    pub clear_completed: Option<bool>,
    // 清空归档时间：传 true 时把 archived_at 置 NULL（撤销归档）。
    pub clear_archived: Option<bool>,
    // 清空截止锚点日：传 true 时把 deadline_date 置 NULL（如撤销推迟到明天时还原无锚点旧数据）。
    pub clear_deadline_date: Option<bool>,
    pub time_slot: Option<String>,
    pub show_in_next: Option<i64>,
    pub order_index: Option<i64>,
    pub completed_time: Option<String>,
    pub archived_at: Option<String>,
    pub reminder_time: Option<String>,
    pub reminder_done: Option<i64>,
    pub wait_auto_next: Option<i64>,
    pub repeat_rule: Option<String>,
    pub clear_repeat_rule: Option<bool>,
    pub next_due_date: Option<String>,
    pub clear_next_due_date: Option<bool>,
    pub repeat_skips: Option<String>,
    pub clear_repeat_skips: Option<bool>,
    pub next_order_index: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct ConvertInput {
    pub title: String,
    pub note: Option<String>,
    pub category: String,
    pub deadline_type: Option<String>,
    pub deadline_date: Option<String>,
    pub priority: Option<i64>,
    pub reminder_time: Option<String>,
}

// ---- 行映射 ----

const SELECT_COLS: &str = "id, title, note, category, status, deadline_type, \
deadline_date, priority, created_time, completed_time, updated_time, \
parent_id, show_in_next, deleted, order_index, reminder_time, reminder_done, time_slot, \
sync_id, deleted_at, wait_auto_next, archived_at, repeat_rule, next_due_date, repeat_skips, next_order_index, converted_at";

fn row_to_tx(row: &rusqlite::Row) -> Transaction {
    Transaction {
        id: row.get(0).unwrap(),
        title: row.get(1).unwrap(),
        note: row.get(2).unwrap(),
        category: row.get(3).unwrap(),
        status: row.get(4).unwrap(),
        deadline_type: row.get(5).unwrap(),
        deadline_date: row.get(6).unwrap(),
        priority: row.get(7).unwrap(),
        created_time: row.get(8).unwrap(),
        completed_time: row.get(9).unwrap(),
        updated_time: row.get(10).unwrap(),
        parent_id: row.get(11).unwrap(),
        show_in_next: row.get(12).unwrap(),
        deleted: row.get(13).unwrap(),
        order_index: row.get(14).unwrap(),
        reminder_time: row.get(15).unwrap(),
        reminder_done: row.get(16).unwrap(),
        time_slot: row.get(17).unwrap(),
        sync_id: row.get(18).unwrap(),
        deleted_at: row.get(19).unwrap(),
        wait_auto_next: row.get(20).unwrap(),
        archived_at: row.get(21).unwrap(),
        repeat_rule: row.get(22).unwrap(),
        next_due_date: row.get(23).unwrap(),
        repeat_skips: row.get(24).unwrap(),
        next_order_index: row.get(25).unwrap(),
        converted_at: row.get(26).unwrap(),
    }
}

fn get_by_id(conn: &Connection, id: i64) -> Result<Transaction, String> {
    let mut stmt = conn
        .prepare(&format!("SELECT {SELECT_COLS} FROM transactions WHERE id = ? AND deleted = 0"))
        .map_err(|e| e.to_string())?;
    let tx = stmt
        .query_row(rusqlite::params![id], |row| Ok(row_to_tx(row)))
        .map_err(|e| e.to_string())?;
    Ok(tx)
}

// ---- Tauri 命令 ----

#[tauri::command]
pub fn list_transactions(
    state: State<Db>,
    query: Option<TransactionQuery>,
) -> Result<Vec<Transaction>, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    // 1.1.11：工作视图只返回未删除且未归档（archived_at IS NULL）的事务。
    let mut sql = format!(
        "SELECT {SELECT_COLS} FROM transactions WHERE deleted = 0 AND archived_at IS NULL"
    );
    let mut conds: Vec<String> = Vec::new();
    let q = query.unwrap_or(TransactionQuery {
        status: None,
        category: None,
        parent_id: None,
    });
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    if let Some(s) = q.status {
        conds.push("status = ?".into());
        params.push(Box::new(s));
    }
    if let Some(c) = q.category {
        match c {
            Some(cat) => {
                conds.push("category = ?".into());
                params.push(Box::new(cat));
            }
            None => conds.push("category IS NULL".into()),
        }
    }
    if let Some(p) = q.parent_id {
        match p {
            Some(pid) => {
                conds.push("parent_id = ?".into());
                params.push(Box::new(pid));
            }
            None => conds.push("parent_id IS NULL".into()),
        }
    }
    if !conds.is_empty() {
        sql.push_str(" AND ");
        sql.push_str(&conds.join(" AND "));
    }
    sql.push_str(" ORDER BY created_time DESC");

    let mut stmt = conn.prepare(&sql).map_err(|e| e.to_string())?;
    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|p| p.as_ref()).collect();
    let rows = stmt
        .query_map(rusqlite::params_from_iter(param_refs), |row| Ok(row_to_tx(row)))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[tauri::command]
pub fn get_transaction(state: State<Db>, id: i64) -> Result<Transaction, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    get_by_id(&conn, id)
}

#[tauri::command]
pub fn create_transaction(
    state: State<Db>,
    input: NewTransactionInput,
) -> Result<Transaction, String> {
    // 0.1.19：后端校验标题——前端已拦，此为兜底：空标题（去空格）或超长都拒绝。
    let title = input.title.trim().to_string();
    if title.is_empty() {
        return Err("标题不能为空".into());
    }
    if title.chars().count() > 200 {
        return Err("标题过长（最多 200 字）".into());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    let status = input.status.unwrap_or_else(|| "inbox".into());
    let deadline_type = input.deadline_type.unwrap_or_else(|| "none".into());
    let time_slot = input.time_slot.unwrap_or_else(|| "none".into());
    // 0.1.19：sync_id——前端带来则用（理论上不应），否则后端生成 UUID v4
    let sync_id = input.sync_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    conn.execute(
        "INSERT INTO transactions \
         (title, note, category, status, deadline_type, deadline_date, priority, reminder_time, time_slot, sync_id, created_time, parent_id, completed_time, archived_at, repeat_rule, next_due_date, repeat_skips, next_order_index) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            title,
            input.note,
            input.category,
            status,
            deadline_type,
            input.deadline_date,
            input.priority,
            input.reminder_time,
            time_slot,
            sync_id,
            now,
            input.parent_id,
            input.completed_time,
            input.archived_at,
            input.repeat_rule,
            input.next_due_date,
            input.repeat_skips,
            input.next_order_index
        ],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    get_by_id(&conn, id)
}

#[tauri::command]
pub fn update_transaction(
    state: State<Db>,
    id: i64,
    patch: PatchInput,
) -> Result<Transaction, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut sets: Vec<String> = Vec::new();
    let mut params: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();
    macro_rules! add {
        ($col:expr, $val:expr) => {
            sets.push(format!("{} = ?", $col));
            params.push(Box::new($val));
        };
    }
    if let Some(v) = patch.title {
        // 0.1.19：后端兜底校验标题——清空（去空格）或超长都拒绝改写。
        let t = v.trim().to_string();
        if t.is_empty() {
            return Err("标题不能为空".into());
        }
        if t.chars().count() > 200 {
            return Err("标题过长（最多 200 字）".into());
        }
        add!("title", t);
    }
    // 0.1.20：清空备注用独立布尔标志 clear_note（JSON 无法表达 Some(None)）。
    // clear_note=true → 置 NULL；否则 patch.note 为 Some(v) 时照常写入（含 Some("") 空串）。
    if let Some(true) = patch.clear_note {
        add!("note", Option::<String>::None);
    } else if let Some(v) = patch.note {
        add!("note", v);
    }
    if let Some(v) = patch.category {
        add!("category", v);
    }
    if let Some(v) = patch.status {
        add!("status", v);
    }
    if let Some(v) = patch.deadline_type {
        add!("deadline_type", v);
    }
    if let Some(true) = patch.clear_deadline_date {
        add!("deadline_date", Option::<String>::None);
    } else if let Some(v) = patch.deadline_date {
        add!("deadline_date", v);
    }
    if let Some(v) = patch.priority {
        add!("priority", v);
    }
    if let Some(true) = patch.clear_parent {
        add!("parent_id", Option::<i64>::None);
    } else if let Some(v) = patch.parent_id {
        add!("parent_id", v);
    }
    if let Some(v) = patch.time_slot {
        add!("time_slot", v);
    }
    if let Some(v) = patch.show_in_next {
        add!("show_in_next", v);
    }
    if let Some(v) = patch.order_index {
        add!("order_index", v);
    }
    if let Some(true) = patch.clear_completed {
        add!("completed_time", Option::<String>::None);
    } else if let Some(v) = patch.completed_time {
        add!("completed_time", v);
    }
    if let Some(true) = patch.clear_archived {
        add!("archived_at", Option::<String>::None);
    } else if let Some(v) = patch.archived_at {
        add!("archived_at", v);
    }
    if let Some(true) = patch.clear_reminder {
        add!("reminder_time", Option::<String>::None);
    } else if let Some(v) = patch.reminder_time {
        add!("reminder_time", v);
    }
    if let Some(v) = patch.reminder_done {
        add!("reminder_done", v);
    }
    if let Some(v) = patch.wait_auto_next {
        add!("wait_auto_next", v);
    }
    if let Some(true) = patch.clear_repeat_rule {
        add!("repeat_rule", Option::<String>::None);
    } else if let Some(v) = patch.repeat_rule {
        add!("repeat_rule", v);
    }
    if let Some(true) = patch.clear_next_due_date {
        add!("next_due_date", Option::<String>::None);
    } else if let Some(v) = patch.next_due_date {
        add!("next_due_date", v);
    }
    if let Some(true) = patch.clear_repeat_skips {
        add!("repeat_skips", Option::<String>::None);
    } else if let Some(v) = patch.repeat_skips {
        add!("repeat_skips", v);
    }
    if let Some(v) = patch.next_order_index {
        add!("next_order_index", v);
    }
    add!("updated_time", chrono::Utc::now().to_rfc3339());

    if sets.is_empty() {
        return get_by_id(&conn, id);
    }
    let sql = format!("UPDATE transactions SET {} WHERE id = ?", sets.join(", "));
    params.push(Box::new(id));
    let param_refs: Vec<&dyn rusqlite::ToSql> = params.iter().map(|p| p.as_ref()).collect();
    conn.execute(&sql, rusqlite::params_from_iter(param_refs))
        .map_err(|e| e.to_string())?;
    get_by_id(&conn, id)
}

// 内部可测试实现：在给定 SQLite 连接上物理删除整棵子树并返回删除前快照（父在前子在后）。
fn delete_subtree_in_conn(conn: &Connection, id: i64) -> Result<Vec<Transaction>, String> {
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;

    let snapshots: Result<Vec<Transaction>, String> = (|| {
        // 1.3.1：删除习惯本体时保留其历史打卡记录（解除 completed 子记录的 parent_id 关联）
        let is_habit: bool = conn
            .query_row(
                "SELECT repeat_rule IS NOT NULL FROM transactions WHERE id = ?1",
                params![id],
                |r| r.get(0),
            )
            .unwrap_or(false);
        if is_habit {
            conn.execute(
                "UPDATE transactions SET parent_id = NULL WHERE parent_id = ?1 AND status = 'completed'",
                params![id],
            )
            .map_err(|e| e.to_string())?;
        }
        // 注意：CTE 列名用 sub_id 而非 id，避免与 SELECT_COLS 中的裸 id 列冲突（ambiguous column name: id）。
        let mut stmt = conn
            .prepare(&format!(
                r#"WITH RECURSIVE sub(sub_id, depth) AS (
                    SELECT id, 0 FROM transactions WHERE id = ?1
                    UNION ALL
                    SELECT t.id, sub.depth + 1 FROM transactions t JOIN sub ON t.parent_id = sub.sub_id
                )
                SELECT {SELECT_COLS} FROM transactions
                JOIN sub ON transactions.id = sub.sub_id
                ORDER BY sub.depth ASC, transactions.id ASC"#
            ))
            .map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map(params![id], |row| Ok(row_to_tx(row)))
            .map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for r in rows {
            out.push(r.map_err(|e| e.to_string())?);
        }
        Ok(out)
    })();

    let snapshots = match snapshots {
        Ok(v) => v,
        Err(e) => {
            let _ = conn.execute_batch("ROLLBACK");
            return Err(e);
        }
    };

    if !snapshots.is_empty() {
        // 先按已查出的 snapshots id 解除子树内 parent_id 引用，再逐条物理删除，
        // 避免 PRAGMA foreign_keys = ON 时删除父子树触发外键约束错误，且不依赖二次递归 CTE。
        for tx in &snapshots {
            if let Err(e) = conn.execute(
                "UPDATE transactions SET parent_id = NULL WHERE id = ?1",
                params![tx.id],
            ) {
                let _ = conn.execute_batch("ROLLBACK");
                return Err(e.to_string());
            }
        }
        for tx in &snapshots {
            if let Err(e) = conn.execute("DELETE FROM transactions WHERE id = ?1", params![tx.id])
            {
                let _ = conn.execute_batch("ROLLBACK");
                return Err(e.to_string());
            }
        }
    }

    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(snapshots)
}

// 1.1.11：物理删除（连带整棵子树，含已归档后代）。
// 删除前先用递归 CTE 按层级由浅入深查出完整快照返回给前端，供 5 秒撤销条按原 id 重插恢复。
#[tauri::command]
pub fn delete_transaction(state: State<Db>, id: i64) -> Result<Vec<Transaction>, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    delete_subtree_in_conn(&conn, id)
}

// 1.1.11：撤销物理删除——将快照按原 id 重新插回 SQLite（AUTOINCREMENT 保证原 id 不被复用）。
// 前端已按父在前子在后排序；单事务原子写回，保留全部原始时间戳与父子关系。
#[tauri::command]
pub fn restore_snapshots(state: State<Db>, rows: Vec<ImportRow>) -> Result<(), String> {
    if rows.is_empty() {
        return Ok(());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    for r in &rows {
        if let Err(e) = conn.execute(
            "INSERT OR REPLACE INTO transactions \
             (id, title, note, category, status, deadline_type, deadline_date, priority, \
              created_time, completed_time, updated_time, parent_id, show_in_next, deleted, \
              order_index, reminder_time, reminder_done, time_slot, sync_id, deleted_at, \
              wait_auto_next, archived_at, repeat_rule, next_due_date, repeat_skips, next_order_index, converted_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27)",
            params![
                r.id,
                r.title,
                r.note,
                r.category,
                r.status,
                r.deadline_type,
                r.deadline_date,
                r.priority,
                r.created_time,
                r.completed_time,
                r.updated_time,
                r.parent_id,
                r.show_in_next,
                r.deleted,
                r.order_index,
                r.reminder_time,
                r.reminder_done,
                r.time_slot,
                r.sync_id,
                r.deleted_at,
                r.wait_auto_next.unwrap_or(0),
                r.archived_at,
                r.repeat_rule,
                r.next_due_date,
                r.repeat_skips,
                r.next_order_index,
                r.converted_at,
            ],
        ) {
            let _ = conn.execute_batch("ROLLBACK");
            return Err(e.to_string());
        }
    }
    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(())
}

// 1.1.11：批量归档（写入 archived_at，使其离开工作视图、继续留存于历史）。
#[tauri::command]
pub fn archive_transactions(
    state: State<Db>,
    ids: Vec<i64>,
    archived_at: String,
) -> Result<(), String> {
    if ids.is_empty() {
        return Ok(());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    for id in ids {
        if let Err(e) = conn.execute(
            "UPDATE transactions SET archived_at = ?1, updated_time = ?2 WHERE id = ?3",
            params![archived_at, now, id],
        ) {
            let _ = conn.execute_batch("ROLLBACK");
            return Err(e.to_string());
        }
    }
    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(())
}

// 1.1.11：撤销批量归档（清空 archived_at，恢复回工作视图）。
#[tauri::command]
pub fn unarchive_transactions(state: State<Db>, ids: Vec<i64>) -> Result<(), String> {
    if ids.is_empty() {
        return Ok(());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    for id in ids {
        if let Err(e) = conn.execute(
            "UPDATE transactions SET archived_at = NULL, updated_time = ?1 WHERE id = ?2",
            params![now, id],
        ) {
            let _ = conn.execute_batch("ROLLBACK");
            return Err(e.to_string());
        }
    }
    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(())
}

// 1.1.11：历史列表——返回所有 status='completed' 且未软删除的记录（无论是否归档）。
#[tauri::command]
pub fn list_history(state: State<Db>) -> Result<Vec<Transaction>, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {SELECT_COLS} FROM transactions \
             WHERE deleted = 0 AND status = 'completed' \
             ORDER BY COALESCE(completed_time, updated_time, created_time) DESC, id DESC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok(row_to_tx(row)))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

// 1.1.11：导出年表 Markdown——经系统「保存文件」对话框写出 .md 文件。
// 返回 "ok" / "cancelled"。
#[tauri::command]
pub fn export_markdown(
    app: tauri::AppHandle,
    default_name: String,
    content: String,
) -> Result<String, String> {
    let path = app
        .dialog()
        .file()
        .set_file_name(&default_name)
        .add_filter("Markdown", &["md"])
        .blocking_save_file();
    match path {
        Some(p) => {
            let pbuf = p.into_path().map_err(|e| e.to_string())?;
            std::fs::write(&pbuf, content).map_err(|e| e.to_string())?;
            Ok("ok".into())
        }
        None => Ok("cancelled".into()),
    }
}

// Inbox 原地转换：强制重填标题/备注并写入分类，status 置 active
#[tauri::command]
pub fn convert_inbox(
    state: State<Db>,
    id: i64,
    input: ConvertInput,
) -> Result<Transaction, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    let deadline_type = input.deadline_type.unwrap_or_else(|| "none".into());
    conn.execute(
        "UPDATE transactions SET title = ?1, note = ?2, category = ?3, status = 'active', \
         deadline_type = ?4, deadline_date = ?5, priority = ?6, reminder_time = ?7, \
         reminder_done = 0, updated_time = ?8, converted_at = ?8 WHERE id = ?9",
        params![
            input.title,
            input.note,
            input.category,
            deadline_type,
            input.deadline_date,
            input.priority,
            input.reminder_time,
            now,
            id
        ],
    )
    .map_err(|e| e.to_string())?;
    get_by_id(&conn, id)
}

// 清空所有数据：物理删除全部事务与倒数日，回到空库（卸载前清理或重置用）。
// 0.2.0：两步确认由前端负责，后端只执行删除；1.8.0 起同步清空独立 countdowns 表。
#[tauri::command]
pub fn reset_all_data(state: State<Db>) -> Result<(), String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    conn.execute_batch("BEGIN IMMEDIATE;").map_err(|e| e.to_string())?;
    if let Err(e) = conn.execute("DELETE FROM transactions", []) {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    if let Err(e) = conn.execute("DELETE FROM countdowns", []) {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    // 重置自增序列（若存在），让新记录 id 从 1 开始。
    let _ = conn.execute("DELETE FROM sqlite_sequence WHERE name IN ('transactions', 'countdowns')", []);
    conn.execute_batch("COMMIT").map_err(|e| e.to_string())?;
    Ok(())
}

// ---- 数据导出 / 导入（备份与迁移，0.1.13） ----
// 导入行结构：与 transactions 表列一一对应（含 id，便于 upsert 保留父子关系）
#[derive(Debug, Deserialize)]
pub struct ImportRow {
    pub id: i64,
    pub title: String,
    pub note: Option<String>,
    pub category: Option<String>,
    pub status: String,
    pub deadline_type: String,
    pub deadline_date: Option<String>,
    pub priority: Option<i64>,
    pub created_time: String,
    pub completed_time: Option<String>,
    pub updated_time: Option<String>,
    pub parent_id: Option<i64>,
    pub show_in_next: i64,
    pub deleted: i64,
    pub order_index: Option<i64>,
    pub reminder_time: Option<String>,
    pub reminder_done: i64,
    pub time_slot: String,
    pub sync_id: Option<String>,   // 0.1.19
    pub deleted_at: Option<String>, // 0.1.19
    pub wait_auto_next: Option<i64>, // 1.0.2
    pub archived_at: Option<String>, // 1.1.11（旧备份缺省为 None）
    pub repeat_rule: Option<String>, // 1.3.0
    pub next_due_date: Option<String>, // 1.3.0
    pub repeat_skips: Option<String>, // 1.3.0
    pub next_order_index: Option<i64>, // 1.3.0
    pub converted_at: Option<String>, // 1.4.0（旧备份缺省为 None）
}

// 导入文件信封：0.2.0 起导出为 { exported_at, transactions }；1.8.0 起追加可选 countdowns 数组。
// 旧版纯数组备份无信封，读取时回退到「最新记录的 updated_time」，且不碰现有倒数日。
#[derive(Debug, Deserialize)]
pub struct BackupEnvelope {
    pub exported_at: Option<String>,
    pub transactions: Vec<ImportRow>,
    #[serde(default)]
    pub countdowns: Option<Vec<crate::countdowns::ImportCountdownRow>>,
}

// 读取备份元信息（供前端确认弹窗显示「哪天备份 / 多少条」）。
#[derive(Debug, Serialize)]
pub struct BackupMeta {
    pub path: String,
    pub exported_at: Option<String>,
    pub count: usize,
    pub countdown_count: Option<usize>,
    pub latest_updated: Option<String>,
}

// 导出：把所有事务（含已软删除）与全部倒数日序列化为 JSON，经系统「保存文件」对话框写出。
// 返回 "ok" / "cancelled"（用户取消）。
#[tauri::command]
pub fn export_data(app: tauri::AppHandle, state: State<Db>) -> Result<String, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {SELECT_COLS} FROM transactions ORDER BY id ASC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok(row_to_tx(row)))
        .map_err(|e| e.to_string())?;
    let mut out: Vec<Transaction> = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    // query_map 的迭代器与 stmt 仍借用 conn，需先释放 stmt 再继续查询/释放 conn
    drop(stmt);
    let countdowns = crate::countdowns::list_all_in_conn(&conn)?;
    drop(conn);

    // 0.2.0：导出包成信封；1.8.0：追加 countdowns，兼容旧版导入器（反序列化会忽略未知字段）。
    let exported_at = chrono::Local::now().to_rfc3339();
    let envelope = serde_json::json!({
        "exported_at": exported_at,
        "transactions": out,
        "countdowns": countdowns
    });
    let json = serde_json::to_string_pretty(&envelope).map_err(|e| e.to_string())?;
    let date = chrono::Local::now().format("%Y-%m-%d").to_string();
    let path = app
        .dialog()
        .file()
        .set_file_name(&format!("nowtree-backup-{}.json", date))
        .add_filter("JSON", &["json"])
        .blocking_save_file();
    match path {
        Some(p) => {
            // FilePath 不实现 AsRef<Path>，需先 into_path() 转成 PathBuf
            let pbuf = p.into_path().map_err(|e| e.to_string())?;
            std::fs::write(&pbuf, json).map_err(|e| e.to_string())?;
            Ok("ok".into())
        }
        None => Ok("cancelled".into()),
    }
}

// 解析导入内容：优先信封 { exported_at, transactions, countdowns? }，失败回退旧版纯数组。
fn parse_backup_payload(
    content: &str,
) -> Result<
    (
        Option<String>,
        Vec<ImportRow>,
        Option<Vec<crate::countdowns::ImportCountdownRow>>,
    ),
    String,
> {
    if let Ok(env) = serde_json::from_str::<BackupEnvelope>(content) {
        return Ok((env.exported_at, env.transactions, env.countdowns));
    }
    let rows = serde_json::from_str::<Vec<ImportRow>>(content).map_err(|e| e.to_string())?;
    Ok((None, rows, None))
}

// 读取备份元信息：经系统「打开文件」对话框选文件，解析后返回日期/条数供前端确认弹窗。
// 用户取消返回 None。路径一并带回，确认后由 import_data 直接读取该路径。
#[tauri::command]
pub fn read_backup_meta(app: tauri::AppHandle) -> Result<Option<BackupMeta>, String> {
    let path = app
        .dialog()
        .file()
        .add_filter("JSON", &["json"])
        .blocking_pick_file();
    let Some(p) = path else {
        return Ok(None);
    };
    let pbuf = p.into_path().map_err(|e| e.to_string())?;
    let content = std::fs::read_to_string(&pbuf).map_err(|e| e.to_string())?;
    let (exported_at, rows, countdowns) = parse_backup_payload(&content)?;
    // 旧版无信封时，用最新记录的 updated_time 近似「备份日期」。
    let latest = rows.iter().filter_map(|r| r.updated_time.clone()).max();
    Ok(Some(BackupMeta {
        path: pbuf.to_string_lossy().to_string(),
        exported_at,
        count: rows.len(),
        countdown_count: countdowns.as_ref().map(|v| v.len()),
        latest_updated: latest,
    }))
}

// 导入前全量校验：任何一行不合法就整体拒绝、一行不写，返回最多前 5 条具体原因。
fn validate_import_rows(conn: &Connection, rows: &mut [ImportRow]) -> Result<(), String> {
    use std::collections::HashSet;

    let mut file_ids = HashSet::with_capacity(rows.len());
    let mut errors: Vec<String> = Vec::new();

    for (idx, r) in rows.iter().enumerate() {
        if !file_ids.insert(r.id) {
            errors.push(format!("第 {} 行 (id={}): 文件内 id 重复", idx + 1, r.id));
        }
    }

    // 预加载库内已有的 id，用于校验 parent_id 跨导入引用
    let mut db_ids = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT id FROM transactions")
            .map_err(|e| e.to_string())?;
        let mut qrows = stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(row) = qrows.next().map_err(|e| e.to_string())? {
            db_ids.insert(row.get::<_, i64>(0).map_err(|e| e.to_string())?);
        }
    }

    let mut seen_sync_ids = HashSet::with_capacity(rows.len());
    for (idx, r) in rows.iter_mut().enumerate() {
        let row_tag = format!("第 {} 行 (id={})", idx + 1, r.id);

        if r.title.trim().is_empty() {
            errors.push(format!("{row_tag}: title 不能为空"));
        }
        if !matches!(r.status.as_str(), "inbox" | "active" | "completed") {
            errors.push(format!("{row_tag}: 非法 status '{}'", r.status));
        }
        if let Some(cat) = &r.category {
            if !matches!(
                cat.as_str(),
                "next_action" | "project" | "waiting" | "someday" | "habit"
            ) {
                errors.push(format!("{row_tag}: 非法 category '{}'", cat));
            }
        }
        if !matches!(
            r.deadline_type.as_str(),
            "none" | "today" | "tomorrow" | "week" | "next_week" | "month" | "date"
        ) {
            errors.push(format!("{row_tag}: 非法 deadline_type '{}'", r.deadline_type));
        }
        if !matches!(r.time_slot.as_str(), "none" | "morning" | "noon" | "evening") {
            errors.push(format!("{row_tag}: 非法 time_slot '{}'", r.time_slot));
        }
        if let Some(pid) = r.parent_id {
            if !file_ids.contains(&pid) && !db_ids.contains(&pid) {
                errors.push(format!("{row_tag}: parent_id {} 指向不存在的事务", pid));
            }
        }

        // sync_id 为空则补新 UUID；非空且文件内重复则报错
        match &r.sync_id {
            Some(sid) if !sid.trim().is_empty() => {
                if !seen_sync_ids.insert(sid.clone()) {
                    errors.push(format!("{row_tag}: sync_id '{}' 文件内重复", sid));
                }
            }
            _ => {
                r.sync_id = Some(uuid::Uuid::new_v4().to_string());
            }
        }
    }

    if !errors.is_empty() {
        let total = errors.len();
        let preview: Vec<String> = errors.into_iter().take(5).collect();
        let suffix = if total > 5 {
            format!("\n…共 {total} 处错误")
        } else {
            String::new()
        };
        return Err(format!("导入校验失败，已取消写入：\n{}{}", preview.join("\n"), suffix));
    }
    Ok(())
}

// 导入：接收已选文件路径，全量校验后在单事务内 upsert（全有或全无），保留父子关系。
// 返回结构化 { count }（C10：替代原先 "imported N" 字符串，前端不再靠正则抠数字）。
// 文件选择由 read_backup_meta 先行完成（以便确认弹窗）。
#[derive(Serialize)]
pub struct ImportResult {
    pub count: usize,
    pub countdown_count: Option<usize>,
}

fn upsert_import_rows_no_tx(conn: &Connection, rows: &[ImportRow]) -> Result<(), String> {
    for r in rows {
        conn.execute(
            "INSERT OR REPLACE INTO transactions \
             (id, title, note, category, status, deadline_type, deadline_date, priority, \
              created_time, completed_time, updated_time, parent_id, show_in_next, deleted, \
              order_index, reminder_time, reminder_done, time_slot, sync_id, deleted_at, \
              wait_auto_next, archived_at, repeat_rule, next_due_date, repeat_skips, next_order_index, converted_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27)",
            params![
                r.id,
                r.title,
                r.note,
                r.category,
                r.status,
                r.deadline_type,
                r.deadline_date,
                r.priority,
                r.created_time,
                r.completed_time,
                r.updated_time,
                r.parent_id,
                r.show_in_next,
                r.deleted,
                r.order_index,
                r.reminder_time,
                r.reminder_done,
                r.time_slot,
                r.sync_id,
                r.deleted_at,
                r.wait_auto_next.unwrap_or(0),
                r.archived_at,
                r.repeat_rule,
                r.next_due_date,
                r.repeat_skips,
                r.next_order_index,
                r.converted_at,
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
fn upsert_import_rows_in_conn(conn: &Connection, rows: &[ImportRow]) -> Result<(), String> {
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    if let Err(e) = upsert_import_rows_no_tx(conn, rows) {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e);
    }
    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(())
}

fn import_payload_in_conn(
    conn: &Connection,
    content: &str,
) -> Result<ImportResult, String> {
    let (_exported_at, mut rows, mut countdowns) = parse_backup_payload(content)?;
    validate_import_rows(conn, &mut rows)?;
    if let Some(cd_rows) = countdowns.as_mut() {
        crate::countdowns::validate_import_countdowns(cd_rows)?;
    }
    conn.execute_batch("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;")
        .map_err(|e| e.to_string())?;
    if let Err(e) = upsert_import_rows_no_tx(conn, &rows) {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e);
    }
    let countdown_count = match countdowns.as_deref() {
        Some(cd_rows) => {
            if let Err(e) = crate::countdowns::upsert_import_countdowns_no_tx(conn, cd_rows) {
                let _ = conn.execute_batch("ROLLBACK");
                return Err(e);
            }
            Some(cd_rows.len())
        }
        // 旧版备份不含 countdowns 字段：完全跳过，不报错且不误删现有倒数日
        None => None,
    };
    if let Err(e) = conn.execute_batch("COMMIT") {
        let _ = conn.execute_batch("ROLLBACK");
        return Err(e.to_string());
    }
    Ok(ImportResult {
        count: rows.len(),
        countdown_count,
    })
}

#[tauri::command]
pub fn import_data(state: State<Db>, path: String) -> Result<ImportResult, String> {
    let content = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    import_payload_in_conn(&conn, &content)
}

// ---- 开机自启动（0.1.13，借助 tauri-plugin-autostart） ----
// 注意：tauri-plugin-autostart 2.5.x 的 trait 方法名为 autolaunch()（非 autostart()），
// 返回 State<AutoLaunchManager>，其自带 enable()/disable()/is_enabled()。
#[tauri::command]
pub fn get_autostart(app: tauri::AppHandle) -> Result<bool, String> {
    app.autolaunch().is_enabled().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_autostart(app: tauri::AppHandle, enable: bool) -> Result<bool, String> {
    let m = app.autolaunch();
    if enable {
        m.enable().map_err(|e| e.to_string())?;
    } else {
        m.disable().map_err(|e| e.to_string())?;
    }
    m.is_enabled().map_err(|e| e.to_string())
}

// ---- 最小化到托盘 / 退出（0.2.0 关闭确认框使用） ----
// 关闭窗口时不再由 Rust 直接 hide，而是 emit 事件给前端弹确认框；
// 用户选「最小化到托盘」→ invoke 此命令真正隐藏；选「退出」→ invoke quit_app 真正退出。
#[tauri::command]
pub fn minimize_to_tray(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        // 1.1.5：关闭确认时窗口会被临时置顶，隐藏前先复位，避免下次显示仍压在最上层。
        let _ = w.set_always_on_top(false);
        #[cfg(target_os = "windows")]
        let _ = w.set_skip_taskbar(true);
        let _ = w.hide();
    }
}

// 1.1.5：关闭确认框弹出前，把主窗口强制提到最前（含从最小化 / 托盘隐藏恢复）。
// 只发事件不激活窗口时，窗口压在其它程序下面，用户看不到确认框、还得先手动调出窗口。
#[tauri::command]
pub fn bring_main_to_front(app: tauri::AppHandle) {
    crate::bring_main_front_topmost(&app);
}

// 1.1.5：取消 / 选择关闭方式后解除临时置顶，恢复正常窗口层级。
#[tauri::command]
pub fn release_main_topmost(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.set_always_on_top(false);
    }
}

#[tauri::command]
pub fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

// ---- 系统主题（1.1.7） ----
// 为什么要有这个命令，而不是用 CSS 的 prefers-color-scheme：
// 本项目实测（WebView2 + 本机深色模式），window.matchMedia("(prefers-color-scheme: light)")
// 在 Tauri 窗口里恒定返回 true，跟系统设置无关 —— 于是「跟随系统」永远落在浅色。
// 注册表 HKCU\...\Themes\Personalize\AppsUseLightTheme 是 Windows 自己判定应用深浅色用的值
// （0 = 深色，1 = 浅色），前端拿它自己写 data-theme，就不再经过 WebView2 的媒体查询。
#[tauri::command]
pub fn get_system_theme() -> String {
    #[cfg(target_os = "windows")]
    {
        use windows::core::w;
        use windows::Win32::System::Registry::{
            RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD,
        };

        // 读不到时按浅色处理：与 Windows 默认值一致，也是「跟随系统」最不刺眼的降级。
        let mut value: u32 = 1;
        let mut size = std::mem::size_of::<u32>() as u32;
        let rc = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
                w!("AppsUseLightTheme"),
                RRF_RT_REG_DWORD,
                None,
                Some(&mut value as *mut u32 as *mut core::ffi::c_void),
                Some(&mut size),
            )
        };
        // 非零返回码统一当作读失败，走上面的浅色默认值。
        if rc.0 == 0 && value == 0 {
            return "dark".to_string();
        }
        "light".to_string()
    }
    #[cfg(not(target_os = "windows"))]
    {
        "light".to_string()
    }
}

/// 1.1.10：接收前端错误边界与全局异常日志，写入本地日志文件。
#[tauri::command]
pub fn log_frontend_error(level: String, message: String) {
    let lv = match level.as_str() {
        "INFO" | "WARN" | "ERROR" | "PANIC" => level.as_str(),
        _ => "ERROR",
    };
    crate::log::write(lv, &format!("[frontend] {message}"));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn delete_subtree_in_conn_deletes_tree_under_foreign_keys_and_returns_snapshots() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        crate::db::migrate(&conn).unwrap();

        conn.execute(
            "INSERT INTO transactions (id, title, category, status, created_time) \
             VALUES (1, '父项目', 'project', 'active', '2026-12-04T08:00:00Z')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO transactions (id, title, category, status, parent_id, created_time) \
             VALUES (2, '子任务', 'next_action', 'active', 1, '2026-12-04T08:01:00Z')",
            [],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO transactions (id, title, category, status, parent_id, created_time) \
             VALUES (3, '孙任务', 'next_action', 'active', 2, '2026-12-04T08:02:00Z')",
            [],
        )
        .unwrap();

        let snaps = delete_subtree_in_conn(&conn, 1).unwrap();
        let ids: Vec<i64> = snaps.iter().map(|t| t.id).collect();
        assert_eq!(ids, vec![1, 2, 3]);
        assert_eq!(snaps[1].parent_id, Some(1));
        assert_eq!(snaps[2].parent_id, Some(2));

        let remaining: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0))
            .unwrap();
        assert_eq!(remaining, 0);
    }

    #[test]
    fn import_allows_child_id_before_parent_id_under_foreign_keys() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
        crate::db::migrate(&conn).unwrap();

        let mk = |id: i64, title: &str, cat: &str, pid: Option<i64>| ImportRow {
            id,
            title: title.into(),
            note: None,
            category: Some(cat.into()),
            status: "active".into(),
            deadline_type: "none".into(),
            deadline_date: None,
            priority: Some(1),
            created_time: "2026-12-04T08:00:00Z".into(),
            completed_time: None,
            updated_time: None,
            parent_id: pid,
            show_in_next: 0,
            deleted: 0,
            order_index: None,
            reminder_time: None,
            reminder_done: 0,
            time_slot: "none".into(),
            sync_id: None,
            deleted_at: None,
            wait_auto_next: Some(0),
            archived_at: None,
            repeat_rule: None,
            next_due_date: None,
            repeat_skips: None,
            next_order_index: None,
            converted_at: None,
        };

        // 模拟导出按 id 升序：子任务 id=1 先于父项目 id=10
        let mut rows = vec![mk(1, "子任务", "next_action", Some(10)), mk(10, "父项目", "project", None)];
        validate_import_rows(&conn, &mut rows).unwrap();
        upsert_import_rows_in_conn(&conn, &rows).unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn import_legacy_backup_without_countdowns_keeps_existing_countdowns() {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrate(&conn).unwrap();

        conn.execute(
            "INSERT INTO countdowns (id, sync_id, title, target_date, mode, repeat_type, category, pinned, created_time) \
             VALUES (1, 'cd-1', '保留生日', '2027-01-18', 'countdown', 'yearly', 'birthday', 1, '2026-12-31T00:00:00Z')",
            [],
        )
        .unwrap();

        let legacy_envelope = r#"{
            "exported_at": "2026-12-01T10:00:00+08:00",
            "transactions": [
                {
                    "id": 1, "title": "老任务", "note": null, "category": "next_action",
                    "status": "active", "deadline_type": "none", "deadline_date": null,
                    "priority": 1, "created_time": "2026-12-01T08:00:00Z",
                    "completed_time": null, "updated_time": null, "parent_id": null,
                    "show_in_next": 0, "deleted": 0, "order_index": null,
                    "reminder_time": null, "reminder_done": 0, "time_slot": "none"
                }
            ]
        }"#;
        let res = import_payload_in_conn(&conn, legacy_envelope).unwrap();
        assert_eq!(res.count, 1);
        assert_eq!(res.countdown_count, None);

        let cd_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM countdowns WHERE title = '保留生日'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cd_cnt, 1);

        // 新版备份带 countdowns 时应一并导入；若倒数日校验失败则事务也整体回滚
        let bad_new_backup = r#"{
            "exported_at": "2026-12-31T10:00:00+08:00",
            "transactions": [
                {
                    "id": 2, "title": "不应写入的事务", "note": null, "category": "next_action",
                    "status": "active", "deadline_type": "none", "deadline_date": null,
                    "priority": 1, "created_time": "2026-12-31T08:00:00Z",
                    "completed_time": null, "updated_time": null, "parent_id": null,
                    "show_in_next": 0, "deleted": 0, "order_index": null,
                    "reminder_time": null, "reminder_done": 0, "time_slot": "none"
                }
            ],
            "countdowns": [
                {
                    "id": 2, "sync_id": "cd-bad", "title": "坏日期", "note": null,
                    "target_date": "2026-02-29", "mode": "countdown", "repeat_type": "none",
                    "category": "other", "pinned": 0, "order_index": 0,
                    "remind_days_before": null, "remind_time": null, "remind_last_key": null,
                    "created_time": "2026-12-31T08:00:00Z", "updated_time": null
                }
            ]
        }"#;
        assert!(import_payload_in_conn(&conn, bad_new_backup).is_err());
        let tx2_cnt: i64 = conn
            .query_row("SELECT COUNT(*) FROM transactions WHERE id = 2", [], |r| r.get(0))
            .unwrap();
        assert_eq!(tx2_cnt, 0);

        let valid_new_backup = r#"{
            "exported_at": "2026-12-31T10:00:00+08:00",
            "transactions": [],
            "countdowns": [
                {
                    "id": 3, "sync_id": "cd-3", "title": "考试日", "note": "带证件",
                    "target_date": "2027-06-07", "mode": "countdown", "repeat_type": "none",
                    "category": "exam", "pinned": 1, "order_index": 0,
                    "remind_days_before": 3, "remind_time": "09:00", "remind_last_key": null,
                    "created_time": "2026-12-31T08:00:00Z", "updated_time": null
                }
            ]
        }"#;
        let res2 = import_payload_in_conn(&conn, valid_new_backup).unwrap();
        assert_eq!(res2.count, 0);
        assert_eq!(res2.countdown_count, Some(1));
        let cd_total: i64 = conn
            .query_row("SELECT COUNT(*) FROM countdowns", [], |r| r.get(0))
            .unwrap();
        assert_eq!(cd_total, 2);
    }
}

