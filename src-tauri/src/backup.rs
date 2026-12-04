use std::path::{Path, PathBuf};
use rusqlite::Connection;

/// 每天首次启动做一份数据库快照；当天已有则跳过（幂等）。
/// 先验 integrity_check，避免坏库覆盖昨天的好备份。
pub fn run_daily_backup(conn: &Connection, dir: &Path) -> Result<Option<PathBuf>, String> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let today = chrono::Local::now().format("%Y-%m-%d").to_string();
    let target = dir.join(format!("nowtree-{today}.sqlite"));
    if target.exists() {
        return Ok(None);
    }

    let verdict: String = conn
        .query_row("PRAGMA integrity_check", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if verdict != "ok" {
        return Err(format!("integrity_check 未通过：{verdict}"));
    }

    conn.execute("VACUUM INTO ?1", [target.to_string_lossy().to_string()])
        .map_err(|e| e.to_string())?;
    rotate(dir, 7)?;
    Ok(Some(target))
}

/// 按文件名升序保留最新的 `keep` 份 `nowtree-*.sqlite` 备份，删除更旧的文件。
fn rotate(dir: &Path, keep: usize) -> Result<(), String> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("nowtree-") && n.ends_with(".sqlite"))
                    .unwrap_or(false)
        })
        .collect();

    files.sort();
    if files.len() > keep {
        for old in &files[..files.len() - keep] {
            std::fs::remove_file(old).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
