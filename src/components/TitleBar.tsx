// 2.0.0：主窗口自定义沉浸顶栏（42px）。
// - 左侧：复用 slotBounds 的动态时段胶囊 + 本地日期；
// - 中央：预留 260–320px 给未来 Ctrl+K 命令面板（本期留空，不放假输入框）；
// - 右侧：Win11 比例（46×32）最小化 / 最大化还原 / 关闭按钮，关闭沿用既有 CloseRequested 拦截流程。
import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { SLOT_BOUNDS_EVENT } from "../utils/slotBounds";
import { formatTitlebarClock, msUntilNextMinute } from "../utils/titlebarClock";

function safeWindow() {
  if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
    return getCurrentWindow();
  }
  return null;
}

export default function TitleBar() {
  const [clock, setClock] = useState(() => formatTitlebarClock());
  const [maximized, setMaximized] = useState(false);

  // 时钟对齐到整分钟刷新，并在用户修改时段分界线或切回窗口时立即同步。
  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      const now = new Date();
      setClock(formatTitlebarClock(now));
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, msUntilNextMinute(now));
    };
    timer = window.setTimeout(refresh, msUntilNextMinute());
    const onSync = () => refresh();
    window.addEventListener(SLOT_BOUNDS_EVENT, onSync);
    window.addEventListener("focus", onSync);
    document.addEventListener("visibilitychange", onSync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(SLOT_BOUNDS_EVENT, onSync);
      window.removeEventListener("focus", onSync);
      document.removeEventListener("visibilitychange", onSync);
    };
  }, []);

  // 同步最大化状态（双击顶栏 / Win+↑ / 系统贴靠都能更新按钮图标）。
  useEffect(() => {
    const win = safeWindow();
    if (!win) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    const syncMax = () => {
      void win
        .isMaximized()
        .then((v) => {
          if (!disposed) setMaximized(v);
        })
        .catch(() => {});
    };
    syncMax();
    void win
      .onResized(syncMax)
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const handleMinimize = () => {
    void safeWindow()?.minimize().catch(() => {});
  };

  const handleToggleMaximize = () => {
    const win = safeWindow();
    if (!win) return;
    void win
      .toggleMaximize()
      .then(() => win.isMaximized().then(setMaximized))
      .catch(() => {});
  };

  const handleClose = () => {
    // 走 Tauri CloseRequested → 后端 prevent_close() 并 emit window-close-requested → 关闭确认框
    void safeWindow()?.close().catch(() => {});
  };

  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-left" data-tauri-drag-region>
        <div className={`titlebar-pill titlebar-pill--${clock.slot}`} data-tauri-drag-region>
          <svg
            viewBox="0 0 24 24"
            width="12"
            height="12"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" />
          </svg>
          <span>
            {clock.timeText} · {clock.slotLabel}
          </span>
        </div>
        <span className="titlebar-date" data-tauri-drag-region>
          {clock.dateText}
        </span>
      </div>

      {/* 预留中央 Ctrl+K 命令面板槽位（260–320px），本期不渲染假输入框 */}
      <div className="titlebar-center" data-tauri-drag-region aria-hidden="true" />

      <div className="titlebar-right" data-tauri-drag-region>
        <button
          type="button"
          className="win-btn"
          onClick={handleMinimize}
          aria-label="最小化"
          title="最小化"
        >
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M1 5h8" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
        <button
          type="button"
          className="win-btn"
          onClick={handleToggleMaximize}
          aria-label={maximized ? "还原" : "最大化"}
          title={maximized ? "还原" : "最大化"}
        >
          {maximized ? (
            <svg viewBox="0 0 10 10" width="10" height="10" fill="none" aria-hidden="true">
              <path d="M3 3V1.5h5.5V7H7" stroke="currentColor" strokeWidth="1.05" />
              <rect x="1.5" y="3" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.05" />
            </svg>
          ) : (
            <svg viewBox="0 0 10 10" width="10" height="10" fill="none" aria-hidden="true">
              <rect x="1.5" y="1.5" width="7" height="7" stroke="currentColor" strokeWidth="1.05" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="win-btn win-btn--close"
          onClick={handleClose}
          aria-label="关闭"
          title="关闭"
        >
          <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.1" />
          </svg>
        </button>
      </div>
    </header>
  );
}
