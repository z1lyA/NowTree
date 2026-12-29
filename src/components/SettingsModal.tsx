// 设置弹窗：统一收纳所有「开关类」偏好（开机自启动、勾选提示音…）。
// 设计意图：后续新增开关类设置时，只需在 SETTINGS 数组加一项 + 给本组件透传对应 props，
// 无需新增独立弹窗或散落到侧边菜单——本组件即「开关类设置的统一容器」。
// 现有开关逻辑（autostart 走 Tauri 命令 / checkSound 走 localStorage）全部复用 App 的 state 与 setter，不重写。
// 非开关类的子设置（如「时段分界线」）以列表项形式嵌入，点击展开独立子弹窗，数据仍走 localStorage。
import { useState } from "react";
import { AnimatePresence } from "framer-motion";
import Modal from "./common/Modal";
import Icon from "./common/Icon";
import SlotBoundsModal from "./SlotBoundsModal";
import WeeklyReviewModal from "./WeeklyReviewModal";
import ReminderPersonalizationModal from "./ReminderPersonalizationModal";
import { getWeeklyReview, weekdayLabel } from "../utils/weeklyReview";
import { CORNER_LABELS, getReminderPrefs } from "../utils/reminderPrefs";
import { getSlotBounds } from "../utils/slotBounds";

interface SettingsModalProps {
  autostart: boolean;
  onToggleAutostart: () => void;
  checkSoundOn: boolean;
  onToggleCheckSound: () => void;
  // 1.1.5：Inbox 每周回顾的预览卡需要真实条数
  inboxCount: number;
  isDev?: boolean;
  onClose: () => void;
}

// 开关清单：新增开关在此追加一项即可（label 用于展示，key 用于映射值与控制函数）。
const SETTINGS: { key: "autostart" | "sound"; label: string }[] = [
  { key: "autostart", label: "开机自启动" },
  { key: "sound", label: "勾选提示音" },
];

export default function SettingsModal({
  autostart,
  onToggleAutostart,
  checkSoundOn,
  onToggleCheckSound,
  inboxCount,
  isDev,
  onClose,
}: SettingsModalProps) {
  const isOn = (k: "autostart" | "sound") =>
    k === "autostart" ? autostart : checkSoundOn;
  const handleToggle = (k: "autostart" | "sound") => {
    if (k === "autostart") onToggleAutostart();
    else onToggleCheckSound();
  };

  // 子弹窗（时段分界线 / Inbox 每周回顾 / 弹窗个性化）的开关状态，数据在 localStorage，不污染 App。
  const [slotBoundsOpen, setSlotBoundsOpen] = useState(false);
  const [weeklyReviewOpen, setWeeklyReviewOpen] = useState(false);
  const [personalizationOpen, setPersonalizationOpen] = useState(false);
  // 1.1.5：每周回顾的设置摘要（子弹窗保存后回读，保证入口行文案即时更新）
  const [weeklyReview, setWeeklyReview] = useState(getWeeklyReview());
  const refreshWeeklyReview = () => setWeeklyReview(getWeeklyReview());
  // 1.1.5：弹窗个性化摘要（位置 / 宽度 / 稍后时长 / 总开关）
  const [reminderPrefs, setReminderPrefs] = useState(getReminderPrefs());
  const refreshReminderPrefs = () => setReminderPrefs(getReminderPrefs());
  const [slotBounds, setSlotBounds] = useState(getSlotBounds());
  const refreshSlotBounds = () => setSlotBounds(getSlotBounds());
  const pad2 = (n: number) => String(n).padStart(2, "0");

  return (
    <Modal
      title="设置"
      onClose={onClose}
      closeOnEsc={!slotBoundsOpen && !weeklyReviewOpen && !personalizationOpen}
      closeOnMask={!slotBoundsOpen && !weeklyReviewOpen && !personalizationOpen}
    >
      <div className="settings-list">
        {SETTINGS.map((s) => {
          const on = isOn(s.key);
          const readOnly = s.key === "autostart" && isDev;
          return (
            <button
              key={s.key}
              type="button"
              className={"settings-row" + (readOnly ? " disabled" : "")}
              disabled={readOnly}
              onClick={() => handleToggle(s.key)}
            >
              <span className="settings-row-label">
                {s.label}
                {readOnly && <span className="settings-badge">开发只读</span>}
              </span>
              <span className={"switch" + (on ? " on" : "")} aria-hidden="true" />
            </button>
          );
        })}

        {/* 非开关类子设置入口：单层分割线行，右侧摘要值 + 箭头。 */}
        <button
          type="button"
          className="settings-row"
          onClick={() => setSlotBoundsOpen(true)}
        >
          <span className="settings-row-label">时段分界线</span>
          <span className="settings-row-right">
            <span className="settings-row-val num">
              {pad2(slotBounds.morningStart)} / {pad2(slotBounds.noonStart)} / {pad2(slotBounds.eveningStart)}
            </span>
            <Icon name="chevron" size={16} className="settings-row-chevron" />
          </span>
        </button>

        <button
          type="button"
          className="settings-row"
          onClick={() => setWeeklyReviewOpen(true)}
        >
          <span className="settings-row-label">Inbox 每周回顾</span>
          <span className="settings-row-right">
            <span className="settings-row-val">
              {weeklyReview.enabled
                ? `每周${weekdayLabel(weeklyReview.weekday).slice(1)}`
                : "已关闭"}
            </span>
            <Icon name="chevron" size={16} className="settings-row-chevron" />
          </span>
        </button>

        <button
          type="button"
          className="settings-row"
          onClick={() => setPersonalizationOpen(true)}
        >
          <span className="settings-row-label">弹窗个性化</span>
          <span className="settings-row-right">
            <span className="settings-row-val num">
              {reminderPrefs.enabled
                ? `${CORNER_LABELS[reminderPrefs.corner]} · ${reminderPrefs.width}px`
                : "已关闭"}
            </span>
            <Icon name="chevron" size={16} className="settings-row-chevron" />
          </span>
        </button>
      </div>

      <AnimatePresence>
        {slotBoundsOpen && (
          <SlotBoundsModal
            key="slot-bounds"
            onClose={() => {
              refreshSlotBounds();
              setSlotBoundsOpen(false);
            }}
          />
        )}
        {weeklyReviewOpen && (
          <WeeklyReviewModal
            key="weekly-review"
            inboxCount={inboxCount}
            onSaved={refreshWeeklyReview}
            onClose={() => setWeeklyReviewOpen(false)}
          />
        )}
        {personalizationOpen && (
          <ReminderPersonalizationModal
            key="personalization"
            onSaved={refreshReminderPrefs}
            onClose={() => setPersonalizationOpen(false)}
          />
        )}
      </AnimatePresence>
    </Modal>
  );
}
