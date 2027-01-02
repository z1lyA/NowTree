use chrono::NaiveDate;
use rusqlite::{params, Connection, OptionalExtension, Row};
use serde::{Deserialize, Serialize};
use tauri::State;

use crate::db::Db;
use crate::models::Countdown;

const SELECT_COLS: &str = "id, sync_id, title, note, target_date, mode, repeat_type, category, \
     pinned, order_index, remind_days_before, remind_time, remind_last_key, created_time, updated_time";

fn row_to_countdown(row: &Row) -> Countdown {
    Countdown {
        id: row.get(0).unwrap_or_default(),
        sync_id: row.get(1).unwrap_or(None),
        title: row.get(2).unwrap_or_default(),
        note: row.get(3).unwrap_or(None),
        target_date: row.get(4).unwrap_or_default(),
        mode: row.get(5).unwrap_or_else(|_| "countdown".into()),
        repeat_type: row.get(6).unwrap_or_else(|_| "none".into()),
        category: row.get(7).unwrap_or_else(|_| "other".into()),
        pinned: row.get(8).unwrap_or(0),
        order_index: row.get(9).unwrap_or(None),
        remind_days_before: row.get(10).unwrap_or(None),
        remind_time: row.get(11).unwrap_or(None),
        remind_last_key: row.get(12).unwrap_or(None),
        created_time: row.get(13).unwrap_or_default(),
        updated_time: row.get(14).unwrap_or(None),
    }
}

fn get_by_id(conn: &Connection, id: i64) -> Result<Countdown, String> {
    conn.query_row(
        &format!("SELECT {SELECT_COLS} FROM countdowns WHERE id = ?1"),
        params![id],
        |row| Ok(row_to_countdown(row)),
    )
    .map_err(|e| e.to_string())
}

pub(crate) fn is_valid_ymd(s: &str) -> bool {
    s.len() == 10 && NaiveDate::parse_from_str(s, "%Y-%m-%d").is_ok()
}

fn is_valid_mode(mode: &str) -> bool {
    matches!(mode, "countdown" | "countup")
}

fn is_valid_repeat(repeat: &str) -> bool {
    matches!(repeat, "none" | "monthly" | "yearly")
}

fn is_valid_remind_days(days: i64) -> bool {
    matches!(days, 0 | 1 | 3 | 7)
}

fn is_valid_remind_time(s: &str) -> bool {
    let bytes = s.as_bytes();
    if bytes.len() != 5 || bytes[2] != b':' {
        return false;
    }
    let Ok(hh) = s[0..2].parse::<u32>() else { return false; };
    let Ok(mm) = s[3..5].parse::<u32>() else { return false; };
    hh <= 23 && mm <= 59
}

fn normalize_remind_config(
    days: Option<i64>,
    time: Option<String>,
) -> Result<(Option<i64>, Option<String>), String> {
    match days {
        None => Ok((None, None)),
        Some(d) => {
            if !is_valid_remind_days(d) {
                return Err(format!("非法提前提醒天数：{d}（仅支持 0/1/3/7）"));
            }
            let normalized_time = match time.as_deref().map(str::trim) {
                Some(t) if !t.is_empty() => {
                    if !is_valid_remind_time(t) {
                        return Err(format!("提醒时刻格式不正确：'{t}'（需为 HH:mm）"));
                    }
                    t.to_string()
                }
                _ => "09:00".to_string(),
            };
            Ok((Some(d), Some(normalized_time)))
        }
    }
}

fn normalize_category(raw: Option<&str>) -> Result<String, String> {
    let trimmed = raw.unwrap_or("other").trim();
    if trimmed.is_empty() {
        return Ok("other".into());
    }
    if trimmed.chars().count() > 32 {
        return Err("分类标签长度不能超过 32 个字符".into());
    }
    Ok(trimmed.to_string())
}

// ---- DTO ----

#[derive(Debug, Deserialize)]
pub struct NewCountdownInput {
    pub sync_id: Option<String>,
    pub title: String,
    pub note: Option<String>,
    pub target_date: String,
    pub mode: Option<String>,
    pub repeat_type: Option<String>,
    pub category: Option<String>,
    pub pinned: Option<i64>,
    pub order_index: Option<i64>,
    pub remind_days_before: Option<i64>,
    pub remind_time: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CountdownPatchInput {
    pub title: Option<String>,
    pub note: Option<String>,
    pub clear_note: Option<bool>,
    pub target_date: Option<String>,
    pub mode: Option<String>,
    pub repeat_type: Option<String>,
    pub category: Option<String>,
    pub pinned: Option<i64>,
    pub order_index: Option<i64>,
    pub clear_order_index: Option<bool>,
    pub remind_days_before: Option<i64>,
    pub clear_remind_days_before: Option<bool>,
    pub remind_time: Option<String>,
    pub clear_remind_time: Option<bool>,
    pub remind_last_key: Option<String>,
    pub clear_remind_last_key: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct CountdownOrderUpdate {
    pub id: i64,
    pub order_index: i64,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct ImportCountdownRow {
    pub id: i64,
    pub sync_id: Option<String>,
    pub title: String,
    pub note: Option<String>,
    pub target_date: String,
    pub mode: String,
    pub repeat_type: String,
    pub category: String,
    pub pinned: i64,
    pub order_index: Option<i64>,
    pub remind_days_before: Option<i64>,
    pub remind_time: Option<String>,
    pub remind_last_key: Option<String>,
    pub created_time: String,
    pub updated_time: Option<String>,
}

// ---- 供备份 / 迁移复用的连接级函数 ----

pub(crate) fn list_all_in_conn(conn: &Connection) -> Result<Vec<Countdown>, String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT {SELECT_COLS} FROM countdowns \
             ORDER BY pinned DESC, CASE WHEN order_index IS NULL THEN 1 ELSE 0 END ASC, order_index ASC, id ASC"
        ))
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok(row_to_countdown(row)))
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

fn create_in_conn(conn: &Connection, input: NewCountdownInput) -> Result<Countdown, String> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err("倒数日标题不能为空".into());
    }
    if !is_valid_ymd(&input.target_date) {
        return Err(format!("目标日期格式不正确：'{}'（需为有效 YYYY-MM-DD）", input.target_date));
    }
    let mode = input.mode.unwrap_or_else(|| "countdown".into());
    if !is_valid_mode(&mode) {
        return Err(format!("非法计日模式：'{mode}'"));
    }
    let repeat_type = input.repeat_type.unwrap_or_else(|| "none".into());
    if !is_valid_repeat(&repeat_type) {
        return Err(format!("非法重复类型：'{repeat_type}'"));
    }
    let category = normalize_category(input.category.as_deref())?;
    let pinned = if input.pinned.unwrap_or(0) != 0 { 1 } else { 0 };
    let note = input.note.and_then(|n| {
        let t = n.trim();
        if t.is_empty() { None } else { Some(t.to_string()) }
    });
    let sync_id = match input.sync_id {
        Some(s) if !s.trim().is_empty() => s,
        _ => uuid::Uuid::new_v4().to_string(),
    };
    let order_index = match input.order_index {
        Some(idx) => idx,
        None => {
            let max_idx: Option<i64> = conn
                .query_row(
                    "SELECT MAX(order_index) FROM countdowns WHERE pinned = ?1",
                    params![pinned],
                    |r| r.get(0),
                )
                .map_err(|e| e.to_string())?;
            max_idx.unwrap_or(-1) + 1
        }
    };
    let (remind_days_before, remind_time) =
        normalize_remind_config(input.remind_days_before, input.remind_time)?;
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO countdowns \
         (sync_id, title, note, target_date, mode, repeat_type, category, pinned, order_index, \
          remind_days_before, remind_time, remind_last_key, created_time, updated_time) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL, ?12, ?12)",
        params![
            sync_id,
            title,
            note,
            input.target_date,
            mode,
            repeat_type,
            category,
            pinned,
            order_index,
            remind_days_before,
            remind_time,
            now
        ],
    )
    .map_err(|e| e.to_string())?;
    let id = conn.last_insert_rowid();
    get_by_id(conn, id)
}

fn update_in_conn(
    conn: &Connection,
    id: i64,
    patch: CountdownPatchInput,
) -> Result<Countdown, String> {
    let cur = get_by_id(conn, id)?;
    let title = match patch.title {
        Some(t) => {
            let trimmed = t.trim();
            if trimmed.is_empty() {
                return Err("倒数日标题不能为空".into());
            }
            trimmed.to_string()
        }
        None => cur.title,
    };
    let note = if patch.clear_note.unwrap_or(false) {
        None
    } else if let Some(n) = patch.note {
        let trimmed = n.trim();
        if trimmed.is_empty() { None } else { Some(trimmed.to_string()) }
    } else {
        cur.note
    };
    let target_date = match patch.target_date {
        Some(d) => {
            if !is_valid_ymd(&d) {
                return Err(format!("目标日期格式不正确：'{d}'（需为有效 YYYY-MM-DD）"));
            }
            d
        }
        None => cur.target_date.clone(),
    };
    let mode = match patch.mode {
        Some(m) => {
            if !is_valid_mode(&m) {
                return Err(format!("非法计日模式：'{m}'"));
            }
            m
        }
        None => cur.mode.clone(),
    };
    let repeat_type = match patch.repeat_type {
        Some(r) => {
            if !is_valid_repeat(&r) {
                return Err(format!("非法重复类型：'{r}'"));
            }
            r
        }
        None => cur.repeat_type.clone(),
    };
    let category = match patch.category {
        Some(c) => normalize_category(Some(&c))?,
        None => cur.category,
    };
    let pinned = match patch.pinned {
        Some(p) => if p != 0 { 1 } else { 0 },
        None => cur.pinned,
    };
    let order_index = if patch.clear_order_index.unwrap_or(false) {
        None
    } else {
        patch.order_index.or(cur.order_index)
    };
    let raw_remind_days = if patch.clear_remind_days_before.unwrap_or(false) {
        None
    } else {
        patch.remind_days_before.or(cur.remind_days_before)
    };
    let raw_remind_time = if patch.clear_remind_time.unwrap_or(false) {
        None
    } else {
        patch.remind_time.or_else(|| cur.remind_time.clone())
    };
    let (remind_days_before, remind_time) =
        normalize_remind_config(raw_remind_days, raw_remind_time)?;
    let remind_params_changed = target_date != cur.target_date
        || mode != cur.mode
        || repeat_type != cur.repeat_type
        || remind_days_before != cur.remind_days_before
        || remind_time != cur.remind_time;
    let remind_last_key = if patch.clear_remind_last_key.unwrap_or(false) {
        None
    } else if let Some(k) = patch.remind_last_key {
        if !is_valid_ymd(&k) {
            return Err(format!("提醒周期锚点格式不正确：'{k}'（需为有效 YYYY-MM-DD）"));
        }
        Some(k)
    } else if remind_params_changed {
        // 目标日/模式/重复/提前天数/时刻变更时自动重置周期标记，确保新设置能正常触发。
        None
    } else {
        cur.remind_last_key
    };
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute(
        "UPDATE countdowns SET title = ?1, note = ?2, target_date = ?3, mode = ?4, \
         repeat_type = ?5, category = ?6, pinned = ?7, order_index = ?8, \
         remind_days_before = ?9, remind_time = ?10, remind_last_key = ?11, updated_time = ?12 \
         WHERE id = ?13",
        params![
            title,
            note,
            target_date,
            mode,
            repeat_type,
            category,
            pinned,
            order_index,
            remind_days_before,
            remind_time,
            remind_last_key,
            now,
            id
        ],
    )
    .map_err(|e| e.to_string())?;
    get_by_id(conn, id)
}

fn delete_in_conn(conn: &Connection, id: i64) -> Result<Option<Countdown>, String> {
    let snap = conn
        .query_row(
            &format!("SELECT {SELECT_COLS} FROM countdowns WHERE id = ?1"),
            params![id],
            |row| Ok(row_to_countdown(row)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if snap.is_some() {
        conn.execute("DELETE FROM countdowns WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    }
    Ok(snap)
}

fn restore_in_conn(conn: &Connection, row: &ImportCountdownRow) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO countdowns \
         (id, sync_id, title, note, target_date, mode, repeat_type, category, pinned, order_index, \
          remind_days_before, remind_time, remind_last_key, created_time, updated_time) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
        params![
            row.id,
            row.sync_id,
            row.title,
            row.note,
            row.target_date,
            row.mode,
            row.repeat_type,
            row.category,
            if row.pinned != 0 { 1 } else { 0 },
            row.order_index,
            row.remind_days_before,
            row.remind_time,
            row.remind_last_key,
            row.created_time,
            row.updated_time
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub(crate) fn validate_import_countdowns(rows: &mut [ImportCountdownRow]) -> Result<(), String> {
    use std::collections::HashSet;

    let mut file_ids = HashSet::with_capacity(rows.len());
    let mut seen_sync_ids = HashSet::with_capacity(rows.len());
    let mut errors: Vec<String> = Vec::new();

    for (idx, r) in rows.iter_mut().enumerate() {
        let tag = format!("倒数日第 {} 行 (id={})", idx + 1, r.id);
        if !file_ids.insert(r.id) {
            errors.push(format!("{tag}: 文件内 id 重复"));
        }
        if r.title.trim().is_empty() {
            errors.push(format!("{tag}: title 不能为空"));
        }
        if !is_valid_ymd(&r.target_date) {
            errors.push(format!("{tag}: 非法 target_date '{}'", r.target_date));
        }
        if !is_valid_mode(&r.mode) {
            errors.push(format!("{tag}: 非法 mode '{}'", r.mode));
        }
        if !is_valid_repeat(&r.repeat_type) {
            errors.push(format!("{tag}: 非法 repeat_type '{}'", r.repeat_type));
        }
        match normalize_category(Some(&r.category)) {
            Ok(c) => r.category = c,
            Err(e) => errors.push(format!("{tag}: {e}")),
        }
        match &r.sync_id {
            Some(sid) if !sid.trim().is_empty() => {
                if !seen_sync_ids.insert(sid.clone()) {
                    errors.push(format!("{tag}: sync_id '{sid}' 文件内重复"));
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
        return Err(format!("倒数日校验失败，已取消写入：\n{}{}", preview.join("\n"), suffix));
    }
    Ok(())
}

// 调用方负责外层 BEGIN/COMMIT，确保与 transactions 备份导入同事务原子提交
pub(crate) fn upsert_import_countdowns_no_tx(
    conn: &Connection,
    rows: &[ImportCountdownRow],
) -> Result<(), String> {
    for r in rows {
        restore_in_conn(conn, r)?;
    }
    Ok(())
}

// ---- Tauri 命令 ----

#[tauri::command]
pub fn list_countdowns(state: State<Db>) -> Result<Vec<Countdown>, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    list_all_in_conn(&conn)
}

#[tauri::command]
pub fn create_countdown(state: State<Db>, input: NewCountdownInput) -> Result<Countdown, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    create_in_conn(&conn, input)
}

#[tauri::command]
pub fn update_countdown(
    state: State<Db>,
    id: i64,
    patch: CountdownPatchInput,
) -> Result<Countdown, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    update_in_conn(&conn, id, patch)
}

#[tauri::command]
pub fn delete_countdown(state: State<Db>, id: i64) -> Result<Option<Countdown>, String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    delete_in_conn(&conn, id)
}

#[tauri::command]
pub fn restore_countdown(state: State<Db>, row: ImportCountdownRow) -> Result<(), String> {
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    if !is_valid_ymd(&row.target_date) {
        return Err(format!("目标日期格式不正确：'{}'", row.target_date));
    }
    restore_in_conn(&conn, &row)
}

#[tauri::command]
pub fn reorder_countdowns(
    state: State<Db>,
    updates: Vec<CountdownOrderUpdate>,
) -> Result<(), String> {
    if updates.is_empty() {
        return Ok(());
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    conn.execute_batch("BEGIN IMMEDIATE;").map_err(|e| e.to_string())?;
    for u in updates {
        if let Err(e) = conn.execute(
            "UPDATE countdowns SET order_index = ?1, updated_time = ?2 WHERE id = ?3",
            params![u.order_index, now, u.id],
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

#[tauri::command]
pub fn reassign_countdown_category(
    state: State<Db>,
    from_category: String,
    to_category: String,
) -> Result<usize, String> {
    let from_c = from_category.trim();
    let to_c = normalize_category(Some(&to_category))?;
    if from_c.is_empty() || from_c == to_c {
        return Ok(0);
    }
    let conn = state.0.lock().unwrap_or_else(|e| e.into_inner());
    let now = chrono::Utc::now().to_rfc3339();
    let changed = conn
        .execute(
            "UPDATE countdowns SET category = ?1, updated_time = ?2 WHERE category = ?3",
            params![to_c, now, from_c],
        )
        .map_err(|e| e.to_string())?;
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mem_conn() -> Connection {
        let conn = Connection::open_in_memory().unwrap();
        crate::db::migrate(&conn).unwrap();
        conn
    }

    #[test]
    fn crud_delete_restore_and_validation() {
        let conn = mem_conn();
        let created = create_in_conn(
            &conn,
            NewCountdownInput {
                sync_id: None,
                title: "妈妈生日".into(),
                note: Some("  订花  ".into()),
                target_date: "2024-02-29".into(),
                mode: Some("countdown".into()),
                repeat_type: Some("yearly".into()),
                category: Some("birthday".into()),
                pinned: Some(1),
                order_index: None,
                remind_days_before: None,
                remind_time: None,
            },
        )
        .unwrap();
        assert_eq!(created.note.as_deref(), Some("订花"));
        assert!(created.sync_id.is_some());
        assert_eq!(created.pinned, 1);

        // 非法公历日期应被拒绝
        let bad = create_in_conn(
            &conn,
            NewCountdownInput {
                sync_id: None,
                title: "错误日期".into(),
                note: None,
                target_date: "2026-02-30".into(),
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                remind_days_before: None,
                remind_time: None,
            },
        );
        assert!(bad.is_err());

        let updated = update_in_conn(
            &conn,
            created.id,
            CountdownPatchInput {
                title: None,
                note: None,
                clear_note: Some(true),
                target_date: None,
                mode: None,
                repeat_type: None,
                category: Some("自定义标签".into()),
                pinned: None,
                order_index: None,
                clear_order_index: None,
                remind_days_before: None,
                clear_remind_days_before: None,
                remind_time: None,
                clear_remind_time: None,
                remind_last_key: None,
                clear_remind_last_key: None,
            },
        )
        .unwrap();
        assert_eq!(updated.note, None);
        assert_eq!(updated.category, "自定义标签");

        let snap = delete_in_conn(&conn, created.id).unwrap().unwrap();
        assert!(list_all_in_conn(&conn).unwrap().is_empty());

        restore_in_conn(
            &conn,
            &ImportCountdownRow {
                id: snap.id,
                sync_id: snap.sync_id.clone(),
                title: snap.title,
                note: snap.note,
                target_date: snap.target_date,
                mode: snap.mode,
                repeat_type: snap.repeat_type,
                category: snap.category,
                pinned: snap.pinned,
                order_index: snap.order_index,
                remind_days_before: snap.remind_days_before,
                remind_time: snap.remind_time,
                remind_last_key: snap.remind_last_key,
                created_time: snap.created_time,
                updated_time: snap.updated_time,
            },
        )
        .unwrap();
        let after = list_all_in_conn(&conn).unwrap();
        assert_eq!(after.len(), 1);
        assert_eq!(after[0].id, created.id);
        assert_eq!(after[0].sync_id, created.sync_id);
    }

    #[test]
    fn validate_import_countdowns_catches_duplicates_and_bad_dates() {
        let mut rows = vec![
            ImportCountdownRow {
                id: 1,
                sync_id: Some("dup".into()),
                title: "A".into(),
                note: None,
                target_date: "2027-01-01".into(),
                mode: "countdown".into(),
                repeat_type: "none".into(),
                category: "other".into(),
                pinned: 0,
                order_index: Some(0),
                remind_days_before: None,
                remind_time: None,
                remind_last_key: None,
                created_time: "2026-12-31T00:00:00Z".into(),
                updated_time: None,
            },
            ImportCountdownRow {
                id: 1,
                sync_id: Some("dup".into()),
                title: " ".into(),
                note: None,
                target_date: "2026-02-29".into(),
                mode: "weird".into(),
                repeat_type: "weekly".into(),
                category: "other".into(),
                pinned: 0,
                order_index: Some(1),
                remind_days_before: None,
                remind_time: None,
                remind_last_key: None,
                created_time: "2026-12-31T00:00:00Z".into(),
                updated_time: None,
            },
        ];
        let err = validate_import_countdowns(&mut rows).unwrap_err();
        assert!(err.contains("id 重复"));
        assert!(err.contains("target_date"));
    }

    #[test]
    fn reminder_validation_and_anchor_key_reset() {
        let conn = mem_conn();
        // 非法提前天数或时刻应拒绝
        assert!(create_in_conn(
            &conn,
            NewCountdownInput {
                sync_id: None,
                title: "坏提前天数".into(),
                note: None,
                target_date: "2027-01-10".into(),
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                remind_days_before: Some(2),
                remind_time: Some("09:00".into()),
            },
        )
        .is_err());
        assert!(create_in_conn(
            &conn,
            NewCountdownInput {
                sync_id: None,
                title: "坏时刻".into(),
                note: None,
                target_date: "2027-01-10".into(),
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                remind_days_before: Some(3),
                remind_time: Some("25:00".into()),
            },
        )
        .is_err());

        let created = create_in_conn(
            &conn,
            NewCountdownInput {
                sync_id: None,
                title: "考试".into(),
                note: None,
                target_date: "2027-01-10".into(),
                mode: Some("countdown".into()),
                repeat_type: Some("none".into()),
                category: Some("exam".into()),
                pinned: None,
                order_index: None,
                remind_days_before: Some(3),
                remind_time: None,
            },
        )
        .unwrap();
        assert_eq!(created.remind_time.as_deref(), Some("09:00"));

        // 写回本周期锚点键
        let acked = update_in_conn(
            &conn,
            created.id,
            CountdownPatchInput {
                title: None,
                note: None,
                clear_note: None,
                target_date: None,
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                clear_order_index: None,
                remind_days_before: None,
                clear_remind_days_before: None,
                remind_time: None,
                clear_remind_time: None,
                remind_last_key: Some("2027-01-10".into()),
                clear_remind_last_key: None,
            },
        )
        .unwrap();
        assert_eq!(acked.remind_last_key.as_deref(), Some("2027-01-10"));

        // 仅改标题保留锚点键
        let renamed = update_in_conn(
            &conn,
            created.id,
            CountdownPatchInput {
                title: Some("考研复试".into()),
                note: None,
                clear_note: None,
                target_date: None,
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                clear_order_index: None,
                remind_days_before: None,
                clear_remind_days_before: None,
                remind_time: None,
                clear_remind_time: None,
                remind_last_key: None,
                clear_remind_last_key: None,
            },
        )
        .unwrap();
        assert_eq!(renamed.remind_last_key.as_deref(), Some("2027-01-10"));

        // 改提醒参数自动重置锚点键
        let changed = update_in_conn(
            &conn,
            created.id,
            CountdownPatchInput {
                title: None,
                note: None,
                clear_note: None,
                target_date: None,
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                clear_order_index: None,
                remind_days_before: Some(1),
                clear_remind_days_before: None,
                remind_time: None,
                clear_remind_time: None,
                remind_last_key: None,
                clear_remind_last_key: None,
            },
        )
        .unwrap();
        assert_eq!(changed.remind_last_key, None);

        // 关闭提醒同步清空时刻
        let disabled = update_in_conn(
            &conn,
            created.id,
            CountdownPatchInput {
                title: None,
                note: None,
                clear_note: None,
                target_date: None,
                mode: None,
                repeat_type: None,
                category: None,
                pinned: None,
                order_index: None,
                clear_order_index: None,
                remind_days_before: None,
                clear_remind_days_before: Some(true),
                remind_time: None,
                clear_remind_time: None,
                remind_last_key: None,
                clear_remind_last_key: None,
            },
        )
        .unwrap();
        assert_eq!(disabled.remind_days_before, None);
        assert_eq!(disabled.remind_time, None);
    }
}
