// 1.8.0：新增 / 编辑倒数日表单弹窗（closeOnMask=false；按目标日期与今天对比自动判定倒数或正数纪念）。
import { useMemo, useState, type FormEvent } from "react";
import Modal from "./common/Modal";
import {
  defaultUnitMode,
  describeCountdown,
  formatDisplayParts,
  inferCountdownMode,
  isValidYmd,
} from "../services/countdownService";
import { useCountdownStore } from "../store/useCountdownStore";
import type {
  Countdown,
  CountdownRepeat,
  CountdownTagDef,
} from "../types/countdown";
import { COUNTDOWN_REPEAT_LABELS } from "../types/countdown";

interface CountdownFormModalProps {
  item?: Countdown;
  tags: CountdownTagDef[];
  todayKey: string;
  defaultCategory?: string;
  onClose: () => void;
}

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
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // 编辑条目若挂着本地配置中已移除的导入标签，保留原选项避免静默改写
  const categoryOptions = useMemo(() => {
    if (tags.some((t) => t.id === category)) return tags;
    return [...tags, { id: category, label: category, color: "neutral" as const }];
  }, [tags, category]);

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
          })
        : await createCountdown({
            title: trimmed,
            mode: inferredMode,
            target_date: targetDate,
            repeat_type: repeatType,
            category,
            note: note.trim() || null,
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

        <label className="cd-field">
          <span className="cd-field-label">分类标签</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categoryOptions.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>

        <label className="cd-field">
          <span className="cd-field-label">备注（可选）</span>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="准备礼物、准考证或想记住的话"
            maxLength={300}
          />
        </label>

        {preview && (
          <div className="cd-form-preview num">
            <span>{preview.modeNote}</span>
            <strong>
              {preview.text}
              <span className="cd-form-preview-date">（{preview.dateLabel}）</span>
            </strong>
          </div>
        )}

        {error && <p className="cd-form-error">{error}</p>}

        <div className="modal-actions cd-form-actions">
          <span className="cd-form-hint">提前提醒将于下一阶段接入</span>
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
