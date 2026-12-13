// 1.3.0：最小启动窗口（独立置顶无边框小窗，脱离 Next 三时段专注当前立刻要做的事）。
// 建窗命令必须为 async（Windows 下同步命令里建 WebView2 会死锁）。

use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const FOCUS_LABEL: &str = "focus";

#[tauri::command]
pub async fn open_focus_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(FOCUS_LABEL) {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
        let _ = app.emit("nowtree:focus-window-state", true);
        return Ok(());
    }

    let win = WebviewWindowBuilder::new(&app, FOCUS_LABEL, WebviewUrl::App("focus.html".into()))
        .title("最小启动")
        .inner_size(280.0, 300.0)
        .min_inner_size(220.0, 130.0)
        .decorations(false)
        .always_on_top(false)
        .skip_taskbar(false)
        .resizable(true)
        .build()
        .map_err(|e| e.to_string())?;

    let _ = win.set_focus();
    let _ = app.emit("nowtree:focus-window-state", true);
    Ok(())
}

#[tauri::command]
pub fn set_focus_always_on_top(app: tauri::AppHandle, on_top: bool) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(FOCUS_LABEL) {
        w.set_always_on_top(on_top).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn close_focus_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window(FOCUS_LABEL) {
        let _ = w.close();
    }
    let _ = app.emit("nowtree:focus-window-state", false);
    Ok(())
}

#[tauri::command]
pub fn is_focus_window_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window(FOCUS_LABEL)
        .and_then(|w| w.is_visible().ok())
        .unwrap_or(false)
}
