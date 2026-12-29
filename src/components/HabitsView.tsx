// 1.3.0：习惯列表视图（目标点形态：名称 + 只读进度点/条 + 连续达标数字带单位，支持拖拽排序与拖到垃圾桶删除）。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTxStore } from "../store/useTxStore";
import { ROW_ANIMATE, ROW_EXIT, ROW_INITIAL, ROW_TRANSITION } from "../utils/motion";
import { computeHabitProgress, isHabitTx } from "../services/habitService";
import { byOrder, type Transaction } from "../types/transaction";
import { useListDrag } from "../hooks/useListDrag";
import DragGhost from "./DragGhost";
import HabitFormModal from "./HabitFormModal";
import HabitDetailModal from "./HabitDetailModal";
import ViewHeader from "./common/ViewHeader";
import EmptyState from "./common/EmptyState";
import { showToast } from "../toast";

export default function HabitsView() {
  const { active, history, todayKey, loadActive, loadHistory, reorder, deleteTx, restoreSnapshots } =
    useTxStore();
  const todayDate = useMemo(() => new Date(`${todayKey}T12:00:00`), [todayKey]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Transaction | null>(null);
  const [detailHabitId, setDetailHabitId] = useState<number | null>(null);
  const { dragId, overIdx, overHalf, dragPos, startDrag } = useListDrag();
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (dragId != null) suppressClickRef.current = true;
  }, [dragId]);

  useEffect(() => {
    if (active.length === 0) void loadActive();
    void loadHistory();
  }, [active.length, loadActive, loadHistory]);

  // 1.3.0：支持全局 Enter 快捷键快速新建习惯
  useEffect(() => {
    const h = () => {
      setEditingHabit(null);
      setFormOpen(true);
    };
    window.addEventListener("nowtree:quick-add", h);
    return () => window.removeEventListener("nowtree:quick-add", h);
  }, []);

  const habits = useMemo(
    () => [...active.filter((t) => isHabitTx(t))].sort(byOrder),
    [active],
  );

  const detailHabit = useMemo(
    () => (detailHabitId != null ? habits.find((h) => h.id === detailHabitId) ?? null : null),
    [habits, detailHabitId],
  );

  const dragTx = dragId != null ? habits.find((h) => h.id === dragId) ?? null : null;

  const handleTrash = useCallback(
    (id: number) => {
      void (async () => {
        const removed = await deleteTx(id);
        if (removed.length === 0) return;
        showToast("已删除", {
          label: "撤销",
          onClick: () => {
            void (async () => {
              try {
                await restoreSnapshots(removed);
                showToast("已恢复");
              } catch {
                showToast("撤销失败，请稍后重试");
              }
            })();
          },
        });
      })();
    },
    [deleteTx, restoreSnapshots],
  );

  return (
    <section className="view habits-view">
      <ViewHeader
        title="Habits"
        count={habits.length}
        onCreate={() => {
          setEditingHabit(null);
          setFormOpen(true);
        }}
      />

      {habits.length === 0 ? (
        <EmptyState>暂无习惯</EmptyState>
      ) : (
        <ul className="habit-list">
          <AnimatePresence initial={false}>
          {habits.map((h) => {
            const p = computeHabitProgress(h, history, todayDate);
            return (
              <motion.li
                key={h.id}
                layout={dragId == null ? "position" : false}
                initial={ROW_INITIAL}
                animate={ROW_ANIMATE}
                exit={ROW_EXIT}
                transition={ROW_TRANSITION}
                data-drag-idx={h.id}
                tabIndex={0}
                role="button"
                aria-label={h.title}
                className={
                  "habit-row draggable-row" +
                  (dragId === h.id ? " dragging" : "") +
                  (overIdx === h.id && dragId !== h.id
                    ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
                    : "")
                }
                onPointerDown={(e) => {
                  suppressClickRef.current = false;
                  startDrag(
                    e,
                    h.id,
                    habits.map((x) => x.id),
                    reorder,
                    { allowCrossCat: false, onTrash: handleTrash },
                  );
                }}
                onClick={() => {
                  if (suppressClickRef.current) {
                    suppressClickRef.current = false;
                    return;
                  }
                  setDetailHabitId(h.id);
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    setDetailHabitId(h.id);
                  }
                }}
              >
                <span className="habit-row-title">{h.title}</span>
                <div className="habit-row-right">
                  {p.displayMode === "dots" ? (
                    <div className="habit-dots" aria-hidden="true">
                      {p.dots.map((filled, idx) => (
                        <span key={idx} className={`habit-dot ${filled ? "filled" : ""}`} />
                      ))}
                    </div>
                  ) : (
                    <div className="habit-bar-wrap" aria-hidden="true">
                      <div className="habit-bar">
                        <div
                          className="habit-bar-fill"
                          style={{
                            width: `${Math.min(100, Math.round((p.done / Math.max(1, p.target)) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="habit-bar-num">
                        {p.done}/{p.target}
                      </span>
                    </div>
                  )}
                  <span className="habit-streak-badge">
                    累计 {p.total} {p.unit}
                  </span>
                </div>
              </motion.li>
            );
          })}
          </AnimatePresence>
        </ul>
      )}

      <AnimatePresence>
        {formOpen && (
          <HabitFormModal
            key="habit-form"
            habit={editingHabit ?? undefined}
            onClose={() => {
              setFormOpen(false);
              setEditingHabit(null);
            }}
          />
        )}
        {detailHabit && (
          <HabitDetailModal
            key="habit-detail"
            habit={detailHabit}
            history={history}
            onClose={() => setDetailHabitId(null)}
            onEdit={() => {
              setEditingHabit(detailHabit);
              setDetailHabitId(null);
              setFormOpen(true);
            }}
          />
        )}
      </AnimatePresence>

      <DragGhost tx={dragTx} pos={dragPos} />
    </section>
  );
}
