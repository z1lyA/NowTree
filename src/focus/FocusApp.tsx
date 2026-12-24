// 1.3.2：最小启动悬浮窗（独立窗口：快速新增最高优先级今日任务 + 内部拖拽排序）。
import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { transactionRepo } from "../data";
import { resolveDeadline, type Transaction } from "../types/transaction";
import { isHabitDueToday } from "../services/habitService";
import { addToFocusList, loadFocusIds, removeFromFocusList, saveFocusIds } from "../utils/focusList";
import { playCheckSound } from "../utils/checkSound";
import { useListDrag } from "../hooks/useListDrag";
import DragGhost from "../components/DragGhost";

export default function FocusApp() {
  const [items, setItems] = useState<Transaction[]>([]);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const { dragId, overIdx, overHalf, dragPos, startDrag } = useListDrag();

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
    const nextIds = visible.map((t) => t.id);
    // 1.5.1：同步移出已删、已完成或当日已不再到期的习惯，防止留作隐藏 ID 后跨零点复活
    if (nextIds.length !== ids.length) {
      saveFocusIds(nextIds);
    }
    setItems(visible);
  }, []);

  useEffect(() => {
    void refresh();
    let unList: (() => void) | undefined;
    let unData: (() => void) | undefined;
    const onLocal = () => void refresh();
    let midnightTimer: number;
    const scheduleMidnight = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 50);
      midnightTimer = window.setTimeout(() => {
        void refresh();
        scheduleMidnight();
      }, Math.max(50, next.getTime() - now.getTime()));
    };
    scheduleMidnight();
    window.addEventListener("nowtree:focus-list-changed", onLocal);
    window.addEventListener("storage", onLocal);
    window.addEventListener("focus", onLocal);

    (async () => {
      try {
        unList = await listen("nowtree:focus-list-changed", () => void refresh());
        unData = await listen("nowtree:data-changed", () => void refresh());
      } catch {
        /* 非 Tauri 环境忽略 */
      }
    })();

    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("nowtree:focus-list-changed", onLocal);
      window.removeEventListener("storage", onLocal);
      window.removeEventListener("focus", onLocal);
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

  function handleReorder(nextIds: number[]) {
    const map = new Map(items.map((t) => [t.id, t]));
    const reordered = nextIds.map((id) => map.get(id)).filter((t): t is Transaction => !!t);
    setItems(reordered);
    saveFocusIds(nextIds);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const title = draft.trim();
    if (!title || saving) return;
    setSaving(true);
    try {
      const dl = resolveDeadline("today", null);
      const created = await transactionRepo.create({
        title,
        category: "next_action",
        status: "active",
        priority: 5,
        deadline_type: dl.type,
        deadline_date: dl.date,
        time_slot: "none",
      });
      addToFocusList(created.id);
      setItems((prev) => [...prev, created]);
      setDraft("");
      setAdding(false);
      await emit("nowtree:data-changed").catch(() => {});
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    saveFocusIds([]);
    setItems([]);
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
            className={`focus-pin-btn ${adding ? "active" : ""}`}
            onClick={() => setAdding((v) => !v)}
            title="新增事务（最高优先级 · 今日）"
            aria-label="新增事务"
          >
            ＋
          </button>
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
      {adding && (
        <form className="focus-add-bar" onSubmit={(e) => void handleAdd(e)}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setAdding(false);
                setDraft("");
              }
            }}
            placeholder="输入标题，回车添加…"
            autoFocus
            maxLength={200}
          />
        </form>
      )}
      <div className="focus-list">
        {items.length === 0 ? (
          <div className="focus-empty">暂无任务</div>
        ) : (
          items.map((t) => (
            <div
              key={t.id}
              data-drag-idx={t.id}
              className={
                "focus-row draggable-row" +
                (dragId === t.id ? " dragging" : "") +
                (overIdx === t.id && dragId !== t.id
                  ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
                  : "")
              }
              onPointerDown={(e) =>
                startDrag(
                  e,
                  t.id,
                  items.map((x) => x.id),
                  handleReorder,
                  { allowCrossCat: false },
                )
              }
            >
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
      <DragGhost tx={dragId != null ? items.find((x) => x.id === dragId) ?? null : null} pos={dragPos} />
    </div>
  );
}
