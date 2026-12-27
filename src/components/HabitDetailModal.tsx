// 1.3.0 / 1.5.0：习惯详情弹窗（进度 + 累计完成量 + 近 7 天可点击补勾/取消 + 跳过/编辑/删除）。
import Modal from "./common/Modal";
import { TIME_SLOT_LABELS, type Transaction } from "../types/transaction";
import {
  computeHabitProgress,
  formatRepeatLabel,
  habitCompletionDates,
  isHabitDueToday,
  parseRepeatRule,
  parseSkips,
  recentDaysForHabit,
} from "../services/habitService";
import { useTxStore } from "../store/useTxStore";
import { showToast } from "../toast";

interface HabitDetailModalProps {
  habit: Transaction;
  history: Transaction[];
  onClose: () => void;
  onEdit: () => void;
}

export default function HabitDetailModal({
  habit,
  history,
  onClose,
  onEdit,
}: HabitDetailModalProps) {
  const { skipHabit, toggleHabitDay, deleteTx, restoreSnapshots, todayKey } = useTxStore();
  const rule = parseRepeatRule(habit.repeat_rule);
  const progress = computeHabitProgress(habit, history, new Date(`${todayKey}T12:00:00`));
  const recentDays = recentDaysForHabit(habit, history, todayKey, 7);
  const today = todayKey;
  const dueToday = isHabitDueToday(habit, today);
  const doneToday = habitCompletionDates(habit, history).includes(today);
  const skippedToday = parseSkips(habit.repeat_skips).includes(today);
  const skipLabel = dueToday
    ? "跳过今日"
    : doneToday
      ? "今日已完成"
      : skippedToday
        ? "今日已跳过"
        : "今日已处理";
  const slot = rule?.defaultSlot ?? habit.time_slot;
  const metaText = `${rule ? formatRepeatLabel(rule) : "每天"}${
    slot !== "none" ? ` · ${TIME_SLOT_LABELS[slot]}` : ""
  }`;

  async function handleDelete() {
    const removed = await deleteTx(habit.id);
    onClose();
    if (removed.length === 0) return;
    showToast("已删除", {
      label: "撤销",
      onClick: () => {
        void restoreSnapshots(removed);
      },
    });
  }

  async function handleSkip() {
    await skipHabit(habit.id);
    onClose();
  }

  async function handleToggleDay(dayKey: string) {
    const res = await toggleHabitDay(habit.id, dayKey);
    if (res === "added") showToast(`已补勾 ${dayKey.slice(5)}`);
    else if (res === "removed") showToast(`已取消 ${dayKey.slice(5)} 打卡`);
  }

  return (
    <Modal
      title={habit.title}
      onClose={onClose}
      className="modal-habit-detail"
      closeOnMask
      titleExtra={
        <span className="habit-streak-badge">
          累计 {progress.total} {progress.unit}
        </span>
      }
    >
      <div className="habit-detail-summary">
        <span className="habit-detail-meta">{metaText}</span>
        {progress.displayMode === "dots" ? (
          <div className="habit-dots" aria-hidden="true">
            {progress.dots.map((filled, idx) => (
              <span key={idx} className={`habit-dot ${filled ? "filled" : ""}`} />
            ))}
          </div>
        ) : (
          <div className="habit-bar-wrap" aria-hidden="true">
            <div className="habit-bar">
              <div
                className="habit-bar-fill"
                style={{ width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.target)) * 100))}%` }}
              />
            </div>
            <span className="habit-bar-num">
              {progress.done}/{progress.target}
            </span>
          </div>
        )}
      </div>

      <div className="habit-logs-row">
        <span className="habit-logs-label">近 7 天</span>
        <div className="habit-recent-days" role="group" aria-label="近 7 天打卡记录">
          {recentDays.map((day) => {
            const stateText = day.done ? "已完成，点击取消" : day.skipped ? "已跳过，点击补勾" : "未完成，点击补勾";
            const label = `${day.date.slice(5)}${day.isToday ? "（今天）" : ""} · ${stateText}`;
            return (
              <button
                key={day.date}
                type="button"
                className={
                  "habit-recent-btn num" +
                  (day.done ? " done" : "") +
                  (!day.done && day.skipped ? " skipped" : "") +
                  (day.isToday ? " today" : "")
                }
                title={label}
                aria-label={label}
                aria-pressed={day.done}
                onClick={() => void handleToggleDay(day.date)}
              >
                {day.dayLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ui-modal-footer">
        <div className="ui-modal-footer-left">
          <button type="button" className="btn-danger-ghost" onClick={() => void handleDelete()}>
            删除
          </button>
        </div>
        <div className="ui-modal-footer-right">
          <button
            type="button"
            className="btn-ghost"
            disabled={!dueToday}
            onClick={() => void handleSkip()}
          >
            {skipLabel}
          </button>
          <button type="button" className="btn-primary" onClick={onEdit}>
            编辑
          </button>
        </div>
      </div>
    </Modal>
  );
}
