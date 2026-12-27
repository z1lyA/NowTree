// 1.1.5：弹窗个性化（设置 → 弹窗个性化）。
//
// 可配置：是否允许弹窗通知 / 屏幕四角位置 / 宽度 / 是否显示每日摘要 / 「稍后」时长。
// 改动保存到 localStorage（utils/reminderPrefs.ts）；位置与宽度在下一次弹窗投递时生效。
import { useState } from "react";
import Modal from "./common/Modal";
import SegmentedControl from "./common/SegmentedControl";
import { pushReminderCards, reminderPreviewCard } from "../services/reminders";
import { showToast } from "../toast";
import {
  CORNER_LABELS,
  CORNER_OPTIONS,
  REMINDER_WIDTH_OPTIONS,
  SNOOZE_OPTIONS,
  getReminderPrefs,
  resetReminderPrefs,
  setReminderPrefs,
  type ReminderPrefs,
} from "../utils/reminderPrefs";

interface ReminderPersonalizationModalProps {
  onClose: () => void;
  // 保存后通知设置窗口刷新入口行摘要
  onSaved: () => void;
}

function widthLabel(w: number): string {
  if (w <= 340) return "窄";
  if (w >= 420) return "宽";
  return "标准";
}

export default function ReminderPersonalizationModal({
  onClose,
  onSaved,
}: ReminderPersonalizationModalProps) {
  const [draft, setDraft] = useState<ReminderPrefs>(getReminderPrefs());

  function save() {
    setReminderPrefs(draft);
    onSaved();
    onClose();
  }

  function restore() {
    resetReminderPrefs();
    onSaved();
    onClose();
  }

  // 用当前草稿（而不是已保存值）预览位置 / 宽度：弹出一张「测试事务」实验卡，
  // 卡上只有「关闭」，不会写入任何事务。方便立刻确认样式、四角位置与宽度。
  function preview() {
    void pushReminderCards([reminderPreviewCard()], draft).then(
      (delivered) =>
        showToast(
          delivered
            ? "已按当前设置弹出实验卡"
            : "预览被跳过：弹窗通知已关闭",
        ),
      (e) => showToast("弹窗创建失败：" + ((e as Error)?.message ?? String(e))),
    );
  }

  return (
    <Modal title="弹窗个性化" onClose={onClose} className="modal-compact">
      <div className="settings-list">
        <button
          type="button"
          className="settings-row"
          onClick={() => setDraft((d) => ({ ...d, enabled: !d.enabled }))}
        >
          <span className="settings-row-label">允许弹窗通知</span>
          <span className={"switch" + (draft.enabled ? " on" : "")} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="settings-row"
          onClick={() => setDraft((d) => ({ ...d, showDailyDigest: !d.showDailyDigest }))}
        >
          <span className="settings-row-label">显示每日摘要卡</span>
          <span
            className={"switch" + (draft.showDailyDigest ? " on" : "")}
            aria-hidden="true"
          />
        </button>
      </div>

      <div className="field">
        <span className="tx-prop-label">弹出位置</span>
        <div className="corner-stage" role="radiogroup" aria-label="弹出位置">
          {CORNER_OPTIONS.map((corner) => {
            const active = draft.corner === corner;
            return (
              <button
                key={corner}
                type="button"
                role="radio"
                aria-checked={active}
                className={`corner-target corner-target--${corner}${active ? " on" : ""}`}
                onClick={() => setDraft((d) => ({ ...d, corner }))}
              >
                {CORNER_LABELS[corner]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="tx-prop-grid">
        <div className="field">
          <span className="tx-prop-label">宽度</span>
          <SegmentedControl
            ariaLabel="弹窗宽度"
            stretch
            value={draft.width}
            onChange={(w) => setDraft((d) => ({ ...d, width: w }))}
            options={REMINDER_WIDTH_OPTIONS.map((w) => ({
              value: w,
              label: widthLabel(w),
              title: `${w}px`,
            }))}
          />
        </div>

        <div className="field">
          <span className="tx-prop-label">稍后</span>
          <SegmentedControl
            ariaLabel="稍后时长"
            stretch
            value={draft.snoozeMinutes}
            onChange={(m) => setDraft((d) => ({ ...d, snoozeMinutes: m }))}
            options={SNOOZE_OPTIONS.map((m) => ({
              value: m,
              label: `${m}分`,
            }))}
          />
        </div>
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
