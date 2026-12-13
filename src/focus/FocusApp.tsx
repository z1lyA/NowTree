// 1.3.0：最小启动悬浮窗（独立置顶窗口）。
// 只显示勾选框 + 缩略标题 + 悬停移出，脱离 Next 三时段束缚，专注当下立刻要做的事。
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { transactionRepo } from "../data";
import type { Transaction } from "../types/transaction";
import { isHabitDueToday } from "../services/habitService";
import { loadFocusIds, removeFromFocusList } from "../utils/focusList";
import { playCheckSound } from "../utils/checkSound";

export default function FocusApp() {
  const [items, setItems] = useState<Transaction[]>([]);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);

  const refresh = useCallback(async () => {
    const ids = loadFocusIds();
    if (ids.length === 0) {
      setItems([]);
      return;
    }
    const all = await transactionRepo.list({});
    const map = new Map(all.map((t) => [t.id, t]));
    const visible: Transaction[] = [];
    for (const id of ids) {
      const t = map.get(id);
      if (t && t.status !== "completed" && isHabitDueToday(t)) {
        visible.push(t);
      }
    }
    setItems(visible);
  }, []);

  useEffect(() => {
    void refresh();
    let unList: (() => void) | undefined;
    let unData: (() => void) | undefined;
    const onLocal = () => void refresh();
    window.addEventListener("nowtree:focus-list-changed", onLocal);
    window.addEventListener("storage", onLocal);

    (async () => {
      try {
        unList = await listen("nowtree:focus-list-changed", () => void refresh());
        unData = await listen("nowtree:data-changed", () => void refresh());
      } catch {
        /* 非 Tauri 环境忽略 */
      }
    })();

    return () => {
      window.removeEventListener("nowtree:focus-list-changed", onLocal);
      window.removeEventListener("storage", onLocal);
      unList?.();
      unData?.();
    };
  }, [refresh]);

  async function handleComplete(t: Transaction) {
    playCheckSound();
    removeFromFocusList(t.id);
    setItems((prev) => prev.filter((x) => x.id !== t.id));
    try {
      await emit("nowtree:focus-complete", t.id);
    } catch {
      /* 忽略 */
    }
  }

  function handleRemove(id: number) {
    removeFromFocusList(id);
    setItems((prev) => prev.filter((x) => x.id !== id));
  }

  function handleClose() {
    void invoke("close_focus_window").catch(() => {
      try {
        void getCurrentWindow().close();
      } catch {
        /* 忽略 */
      }
    });
  }

  function toggleAlwaysOnTop() {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    void invoke("set_focus_always_on_top", { onTop: next }).catch(() => {});
  }

  function handleDragTitlebar(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    void getCurrentWindow().startDragging().catch(() => {});
  }

  return (
    <div className="focus-shell">
      <header className="focus-titlebar" onMouseDown={handleDragTitlebar}>
        <span className="focus-titlebar-text">最小启动</span>
        <div className="focus-titlebar-actions">
          <button
            type="button"
            className={`focus-pin-btn ${alwaysOnTop ? "active" : ""}`}
            onClick={toggleAlwaysOnTop}
            title={alwaysOnTop ? "取消置顶" : "置顶窗口"}
            aria-label={alwaysOnTop ? "取消置顶" : "置顶窗口"}
          >
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
            </svg>
          </button>
          <button
            type="button"
            className="focus-close-btn"
            onClick={handleClose}
            title="关闭"
            aria-label="关闭最小启动窗口"
          >
            ✕
          </button>
        </div>
      </header>
      <div className="focus-list">
        {items.length === 0 ? (
          <div className="focus-empty">暂无任务</div>
        ) : (
          items.map((t) => (
            <div key={t.id} className="focus-row">
              <label className="done-box" title="标记完成">
                <input
                  type="checkbox"
                  checked={false}
                  onChange={() => void handleComplete(t)}
                />
              </label>
              <span className="focus-row-title" title={t.title}>
                {t.title}
              </span>
              <button
                type="button"
                className="focus-row-remove"
                onClick={() => handleRemove(t.id)}
                title="从最小启动移出"
                aria-label="移出"
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
