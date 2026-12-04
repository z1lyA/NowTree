use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static LOG_DIR: OnceLock<PathBuf> = OnceLock::new();

/// 初始化极简文件日志：建目录、清理超过 7 天的旧日志、安装 panic hook（保留原 hook）。
pub fn init(dir: &Path) {
    let _ = fs::create_dir_all(dir);
    let _ = LOG_DIR.set(dir.to_path_buf());
    rotate_logs(dir, 7);

    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let loc = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown".to_string());
        let payload = if let Some(s) = info.payload().downcast_ref::<&str>() {
            (*s).to_string()
        } else if let Some(s) = info.payload().downcast_ref::<String>() {
            s.clone()
        } else {
            "panic".to_string()
        };
        write("PANIC", &format!("{loc} | {payload}"));
        prev(info);
    }));

    write("INFO", "NowTree 启动");
}

/// 追加写一行日志到 `nowtree-YYYY-MM-DD.log`；失败一律吞掉，不拖垮主流程。
pub fn write(level: &str, msg: &str) {
    let Some(dir) = LOG_DIR.get() else {
        return;
    };
    let now = chrono::Local::now();
    let date = now.format("%Y-%m-%d").to_string();
    let ts = now.format("%Y-%m-%d %H:%M:%S").to_string();
    let path = dir.join(format!("nowtree-{date}.log"));
    let clean_msg = msg.replace('\r', " ").replace('\n', " | ");
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = writeln!(file, "[{ts}] [{level}] {clean_msg}");
    }
}

/// 按文件名升序保留最近 `keep` 天的 `nowtree-*.log`。
fn rotate_logs(dir: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| {
            p.is_file()
                && p.file_name()
                    .and_then(|n| n.to_str())
                    .map(|n| n.starts_with("nowtree-") && n.ends_with(".log"))
                    .unwrap_or(false)
        })
        .collect();
    files.sort();
    if files.len() > keep {
        for old in &files[..files.len() - keep] {
            let _ = fs::remove_file(old);
        }
    }
}
