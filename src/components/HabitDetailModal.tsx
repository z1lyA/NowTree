// 1.3.0：习惯详情弹窗（进度 + 连续达标 + 近期记录 + 跳过/编辑/删除）。
import Modal from "./common/Modal";
import { TIME_SLOT_LABELS, type Transaction } from "../types/transaction";
import {
  computeHabitProgress,
  fmtLocalDate,
  formatRepeatLabel,
  habitCompletionDates,
  isHabitDueToday,
  parseRepeatRule,
  parseSkips,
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
  const { skipHabit, deleteTx, restoreSnapshots } = useTxStore();
  const rule = parseRepeatRule(habit.repeat_rule);
  const progress = computeHabitProgress(habit, history);
  const today = fmtLocalDate(new Date());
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

  return (
    <Modal
      title={habit.title}
      onClose={onClose}
      className="modal-habit-detail"
      closeOnMask
      titleExtra={
        <span className="habit-streak-badge">
          {progress.streak} {progress.unit}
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

      {progress.recentLogs.length > 0 && (
        <div className="habit-logs-row">
          <span className="habit-logs-label">最近完成：</span>
          <div className="habit-logs">
            {progress.recentLogs.slice(0, 4).map((log, i) => (
              <span key={`${log.date}-${log.kind}-${i}`} className={`habit-log-chip ${log.kind}`}>
                {log.date.slice(5)} {log.kind === "done" ? "完成" : "跳过"}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="habit-detail-actions">
        <button type="button" className="btn-danger-ghost" onClick={() => void handleDelete()}>
          删除
        </button>
        <div className="habit-detail-right">
          <button
            type="button"
            className="btn-secondary"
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
