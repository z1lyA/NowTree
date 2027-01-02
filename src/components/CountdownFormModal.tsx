// 1.8.0：新增 / 编辑倒数日表单弹窗（closeOnMask=false；按目标日期与今天对比自动判定倒数或正数纪念）。
import { useMemo, useState, type FormEvent } from "react";
import Modal from "./common/Modal";
import { TimeOnlyPopover } from "./TimeWheel";
import {
  defaultUnitMode,
  describeCountdown,
  evaluateCountdownReminder,
  formatDisplayParts,
  inferCountdownMode,
  isValidRemindTime,
  isValidYmd,
} from "../services/countdownService";
import { useCountdownStore } from "../store/useCountdownStore";
import type {
  Countdown,
  CountdownRemindDays,
  CountdownRepeat,
  CountdownTagDef,
} from "../types/countdown";
import {
  COUNTDOWN_REMIND_OPTIONS,
  COUNTDOWN_REPEAT_LABELS,
  DEFAULT_COUNTDOWN_REMIND_TIME,
} from "../types/countdown";

interface CountdownFormModalProps {
  item?: Countdown;
  tags: CountdownTagDef[];
  todayKey: string;
  defaultCategory?: string;
  onClose: () => void;
}

type StringRemindDays = "0" | "1" | "3" | "7";

export default function CountdownFormModal({
  item,
  tags,
  todayKey,
  defaultCategory,
  onClose,
}: CountdownFormModalProps) {
  const createCountdown = useCountdownStore((s) => s.createCountdown);
  const updateCountdown = useCountdownStore((s) => s.updateCountdown);

  const fallbackCat = useMemo(() => {
    if (item?.category) return item.category;
    if (defaultCategory && defaultCategory !== "all") return defaultCategory;
    return tags[0]?.id ?? "other";
  }, [item, defaultCategory, tags]);

  const [title, setTitle] = useState(item?.title ?? "");
  const [targetDate, setTargetDate] = useState(item?.target_date ?? todayKey);
  const [repeatType, setRepeatType] = useState<CountdownRepeat>(item?.repeat_type ?? "none");
  const [category, setCategory] = useState(fallbackCat);
  const [note, setNote] = useState(item?.note ?? "");
  const [remindDays, setRemindDays] = useState<"none" | StringRemindDays>(() =>
    item?.remind_days_before != null ? (String(item.remind_days_before) as StringRemindDays) : "none",
  );
  const [remindTime, setRemindTime] = useState(item?.remind_time ?? DEFAULT_COUNTDOWN_REMIND_TIME);
  const [timePopOpen, setTimePopOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // 编辑条目若挂着本地配置中已移除的导入标签，保留原选项避免静默改写
  const categoryOptions = useMemo(() => {
    if (tags.some((t) => t.id === category)) return tags;
    return [...tags, { id: category, label: category, color: "neutral" as const }];
  }, [tags, category]);

  const activeTag = useMemo(
    () => categoryOptions.find((t) => t.id === category) ?? categoryOptions[0],
    [categoryOptions, category],
  );

  const inferredMode = useMemo(
    () => (isValidYmd(targetDate) ? inferCountdownMode(targetDate, todayKey) : "countdown"),
    [targetDate, todayKey],
  );

  const preview = useMemo(() => {
    if (!isValidYmd(targetDate)) return null;
    const display = describeCountdown(
      { target_date: targetDate, mode: inferredMode, repeat_type: repeatType },
      todayKey,
    );
    const parts = formatDisplayParts(display, defaultUnitMode(display.days));
    const text =
      display.kind === "today"
        ? display.headline
        : `${display.prefix} ${parts.map((p) => `${p.value} ${p.unit}`).join(" ")}`.trim();
    const modeNote =
      display.kind === "today"
        ? "就是今天"
        : inferredMode === "countup"
          ? "已过日期 · 自动正数"
          : "未来日期 · 自动倒数";
    return { text, modeNote, dateLabel: display.dateLabel };
  }, [targetDate, inferredMode, repeatType, todayKey]);

  const remindPreview = useMemo(() => {
    if (remindDays === "none" || !isValidYmd(targetDate) || !isValidRemindTime(remindTime)) {
      return null;
    }
    const daysNum = Number(remindDays) as CountdownRemindDays;
    const refNow = new Date(`${todayKey}T00:00:00`);
    const ev = evaluateCountdownReminder(
      {
        target_date: targetDate,
        mode: inferredMode,
        repeat_type: repeatType,
        remind_days_before: daysNum,
        remind_time: remindTime,
        remind_last_key: null,
      },
      refNow,
    );
    if (!ev) return "一次性已过日期不会提醒";
    const repeatSuffix =
      repeatType === "yearly"
        ? " · 每年"
        : repeatType === "monthly"
          ? " · 每月"
          : "";
    return `${ev.remindDate.slice(5)} ${remindTime} 提醒${repeatSuffix}`;
  }, [remindDays, remindTime, targetDate, inferredMode, repeatType, todayKey]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const trimmed = title.trim();
    if (!trimmed) {
      setError("请填写倒数日标题");
      return;
    }
    if (!isValidYmd(targetDate)) {
      setError("请选择有效的公历日期");
      return;
    }
    const remindEnabled = remindDays !== "none";
    if (remindEnabled && !isValidRemindTime(remindTime)) {
      setError("请选择有效的提醒时刻（HH:mm）");
      return;
    }
    const remindDaysNum = remindEnabled ? (Number(remindDays) as CountdownRemindDays) : null;
    setError(null);
    setSaving(true);
    try {
      const ok = item
        ? await updateCountdown(item.id, {
            title: trimmed,
            mode: inferredMode,
            target_date: targetDate,
            repeat_type: repeatType,
            category,
            ...(note.trim() ? { note: note.trim() } : { clear_note: true }),
            ...(remindEnabled
              ? { remind_days_before: remindDaysNum, remind_time: remindTime }
              : {
                  clear_remind_days_before: true,
                  clear_remind_time: true,
                  clear_remind_last_key: true,
                }),
          })
        : await createCountdown({
            title: trimmed,
            mode: inferredMode,
            target_date: targetDate,
            repeat_type: repeatType,
            category,
            note: note.trim() || null,
            remind_days_before: remindDaysNum,
            remind_time: remindEnabled ? remindTime : null,
          });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={item ? "编辑倒数日" : "新建倒数日"}
      onClose={onClose}
      closeOnEsc={!timePopOpen}
      closeOnMask={false}
      className="modal-countdown-form"
    >
      <form className="cd-form" onSubmit={(e) => void handleSubmit(e)}>
        <label className="cd-field">
          <span className="cd-field-label">标题</span>
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (error) setError(null);
            }}
            placeholder="例如：妈妈生日、研究生复试"
            maxLength={60}
            autoFocus
          />
        </label>

        <div className="cd-form-row">
          <label className="cd-field">
            <span className="cd-field-label">目标日期（公历）</span>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => {
                setTargetDate(e.target.value);
                if (error) setError(null);
              }}
              required
            />
          </label>
          <label className="cd-field">
            <span className="cd-field-label">重复规则</span>
            <select
              value={repeatType}
              onChange={(e) => setRepeatType(e.target.value as CountdownRepeat)}
            >
              <option value="none">{COUNTDOWN_REPEAT_LABELS.none}</option>
              <option value="monthly">{COUNTDOWN_REPEAT_LABELS.monthly}（公历）</option>
              <option value="yearly">{COUNTDOWN_REPEAT_LABELS.yearly}（公历）</option>
            </select>
          </label>
        </div>

        <div className="cd-field">
          <span className="cd-field-label">分类标签</span>
          <div className="cd-tag-chips" role="radiogroup" aria-label="分类标签">
            {categoryOptions.map((t) => {
              const selected = t.id === category;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`cd-tag-chip cd-tag-chip--${t.color}${selected ? " is-selected" : ""}`}
                  onClick={() => setCategory(t.id)}
                >
                  <span className="cd-tag-chip-dot" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="cd-form-row">
          <label className="cd-field">
            <span className="cd-field-label">提前提醒</span>
            <select
              value={remindDays}
              onChange={(e) => {
                const next = e.target.value as "none" | StringRemindDays;
                setRemindDays(next);
                if (next === "none") setTimePopOpen(false);
                if (error) setError(null);
              }}
            >
              <option value="none">不提醒</option>
              {COUNTDOWN_REMIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={String(opt.value)}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          <div className="cd-field">
            <span className="cd-field-label">提醒时刻</span>
            <div className="cd-time-picker">
              <button
                type="button"
                className="cd-time-trigger num"
                disabled={remindDays === "none"}
                aria-label="选择提醒时刻"
                aria-expanded={timePopOpen}
                onClick={() => setTimePopOpen((o) => !o)}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9" />
                  <path d="M12 7v5l3 2" />
                </svg>
                <span>{remindTime}</span>
              </button>
              {timePopOpen && remindDays !== "none" && (
                <TimeOnlyPopover
                  value={remindTime}
                  onChange={(hm) => {
                    setRemindTime(hm);
                    if (error) setError(null);
                  }}
                  onClose={() => setTimePopOpen(false)}
                />
              )}
            </div>
          </div>
        </div>

        <label className="cd-field">
          <span className="cd-field-label">备注（可选）</span>
          <textarea
            rows={1}
            className="cd-note-input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="准备礼物、准考证或想记住的话"
            maxLength={300}
          />
        </label>

        {preview && (
          <div className={`cd-form-preview num cd-form-preview--${activeTag?.color ?? "neutral"}`}>
            <span className="cd-form-preview-left">
              {remindPreview ? (
                <>
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  <span>{remindPreview}</span>
                </>
              ) : (
                <span>{preview.modeNote}</span>
              )}
            </span>
            <strong className="cd-form-preview-right">
              {preview.text}
              <span className="cd-form-preview-date"> · {preview.dateLabel}</span>
            </strong>
          </div>
        )}

        {error && <p className="cd-form-error">{error}</p>}

        <div className="modal-actions cd-form-actions cd-form-actions--end">
          <div className="cd-form-btns">
            <button type="button" className="btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? "保存中…" : "保存"}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
