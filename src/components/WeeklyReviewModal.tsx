// 1.1.5：Inbox 每周回顾提醒的设置子弹窗（仿 SlotBoundsModal：草稿 + 保存才落盘）。
// 入口在「设置 → Inbox 每周回顾」；默认启用、每周日，可在周一–周日之间任选。
import { useState } from "react";
import Modal from "./common/Modal";
import SegmentedControl from "./common/SegmentedControl";
import {
  WEEKDAY_LABELS,
  getWeeklyReview,
  resetWeeklyReview,
  setWeeklyReview,
  type WeeklyReviewSetting,
} from "../utils/weeklyReview";
import { pushReminderCards, weeklyReviewPreviewCard } from "../services/reminders";
import { showToast } from "../toast";

interface WeeklyReviewModalProps {
  inboxCount: number;
  onClose: () => void;
  // 保存 / 恢复默认后通知外层刷新「当前设置」文案
  onSaved: () => void;
}

// 展示顺序：周一 → 周日（存储仍用 JS getDay()：0=周日）。
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export default function WeeklyReviewModal({
  inboxCount,
  onClose,
  onSaved,
}: WeeklyReviewModalProps) {
  const [draft, setDraft] = useState<WeeklyReviewSetting>(getWeeklyReview());

  function save() {
    setWeeklyReview(draft);
    onSaved();
    onClose();
  }

  function restore() {
    resetWeeklyReview();
    onSaved();
    onClose();
  }

  function preview() {
    // 用真实 Inbox 数量弹一张卡，方便立刻确认卡片样式与内容。
    // 用独立的 preview key：避免覆盖掉正在显示的正式每周回顾卡。
    void pushReminderCards([weeklyReviewPreviewCard(inboxCount)]);
    showToast(
      inboxCount > 0
        ? `已弹出预览（Inbox ${inboxCount} 条）`
        : "已弹出预览（Inbox 目前为空）",
    );
  }

  return (
    <Modal title="Inbox 每周回顾" onClose={onClose} className="modal-compact">
      <div className="settings-list">
        <button
          type="button"
          className="settings-row"
          onClick={() => setDraft((d) => ({ ...d, enabled: !d.enabled }))}
        >
          <span className="settings-row-label">启用每周回顾提醒</span>
          <span className={"switch" + (draft.enabled ? " on" : "")} aria-hidden="true" />
        </button>
      </div>

      <div className="field">
        <span className="tx-prop-label">提醒日</span>
        <SegmentedControl
          ariaLabel="提醒日"
          stretch
          value={draft.weekday}
          onChange={(w) => setDraft((d) => ({ ...d, weekday: w }))}
          options={WEEKDAY_ORDER.map((w) => ({
            value: w,
            label: WEEKDAY_LABELS[w].replace(/^周/, ""),
          }))}
        />
      </div>

      <div className="ui-modal-footer">
        <div className="ui-modal-footer-left">
          <button type="button" className="btn-ghost" onClick={restore}>
            恢复默认
          </button>
        </div>
        <div className="ui-modal-footer-right">
          <button type="button" className="btn-ghost" onClick={preview}>
            预览
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn-primary" onClick={save}>
            保存
          </button>
        </div>
      </div>
    </Modal>
  );
}
