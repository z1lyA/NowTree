// 1.8.0：管理倒数日自定义分类标签弹窗（含行内编辑，closeOnMask=false）。
import { useState, type FormEvent } from "react";
import Modal from "./common/Modal";
import Icon from "./common/Icon";
import { DEFAULT_COUNTDOWN_TAGS, TAG_COLOR_OPTIONS } from "../utils/countdownTags";
import type { CountdownTagColor, CountdownTagDef } from "../types/countdown";
import { showToast } from "../toast";

interface CountdownTagModalProps {
  tags: CountdownTagDef[];
  counts: Record<string, number>;
  onAdd: (label: string, color: CountdownTagColor) => CountdownTagDef | null;
  onUpdate: (id: string, patch: { label?: string; color?: CountdownTagColor }) => void;
  onRemove: (id: string) => Promise<void>;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

export default function CountdownTagModal({
  tags,
  counts,
  onAdd,
  onUpdate,
  onRemove,
  onRestoreDefaults,
  onClose,
}: CountdownTagModalProps) {
  const [draftLabel, setDraftLabel] = useState("");
  const [draftColor, setDraftColor] = useState<CountdownTagColor>("accent");
  const [error, setError] = useState<string | null>(null);
  const [editingNames, setEditingNames] = useState<Record<string, string>>({});

  function handleAdd(e: FormEvent) {
    e.preventDefault();
    const trimmed = draftLabel.trim();
    if (!trimmed) {
      setError("请输入标签名称");
      return;
    }
    const created = onAdd(trimmed, draftColor);
    if (!created) {
      setError("已存在同名标签");
      return;
    }
    setDraftLabel("");
    setError(null);
  }

  function commitRename(tag: CountdownTagDef) {
    const raw = editingNames[tag.id];
    if (raw == null) return;
    const trimmed = raw.trim();
    if (!trimmed) {
      setEditingNames((prev) => {
        const next = { ...prev };
        delete next[tag.id];
        return next;
      });
      return;
    }
    if (trimmed !== tag.label && tags.some((t) => t.id !== tag.id && t.label === trimmed)) {
      showToast("已存在同名标签");
      setEditingNames((prev) => {
        const next = { ...prev };
        delete next[tag.id];
        return next;
      });
      return;
    }
    if (trimmed !== tag.label) {
      onUpdate(tag.id, { label: trimmed });
    }
    setEditingNames((prev) => {
      const next = { ...prev };
      delete next[tag.id];
      return next;
    });
  }

  return (
    <Modal
      title="管理分类标签"
      onClose={onClose}
      closeOnMask={false}
      className="modal-countdown-tags"
    >
      <div className="cd-tag-mgr">
        <ul className="cd-tag-list">
          {tags.map((tag) => {
            const nameVal = editingNames[tag.id] ?? tag.label;
            const used = counts[tag.id] ?? 0;
            return (
              <li key={tag.id} className="cd-tag-row">
                <input
                  type="text"
                  className="cd-tag-input"
                  value={nameVal}
                  maxLength={16}
                  aria-label={`标签名称：${tag.label}`}
                  onChange={(e) =>
                    setEditingNames((prev) => ({ ...prev, [tag.id]: e.target.value }))
                  }
                  onBlur={() => commitRename(tag)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitRename(tag);
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                />
                <div className="cd-color-dots" role="radiogroup" aria-label={`${tag.label} 配色`}>
                  {TAG_COLOR_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={tag.color === opt.value}
                      title={opt.label}
                      className={`cd-color-dot cd-color-dot--${opt.value}${tag.color === opt.value ? " on" : ""}`}
                      onClick={() => onUpdate(tag.id, { color: opt.value })}
                    />
                  ))}
                </div>
                <span className="cd-tag-count num" title="关联倒数日数量">
                  {used}
                </span>
                <button
                  type="button"
                  className="ui-icon-btn danger cd-tag-del"
                  disabled={Boolean(tag.protected)}
                  title={tag.protected ? "兜底分类不可删除" : used > 0 ? "删除（关联项将归入「其他」）" : "删除标签"}
                  aria-label={`删除标签 ${tag.label}`}
                  onClick={() => void onRemove(tag.id)}
                >
                  <Icon name="delete" size={14} />
                </button>
              </li>
            );
          })}
        </ul>

        <form className="cd-tag-add" onSubmit={handleAdd}>
          <input
            type="text"
            value={draftLabel}
            maxLength={16}
            placeholder="新增标签名（如：旅行、账单）"
            onChange={(e) => {
              setDraftLabel(e.target.value);
              if (error) setError(null);
            }}
          />
          <div className="cd-color-dots" role="radiogroup" aria-label="新标签配色">
            {TAG_COLOR_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={draftColor === opt.value}
                title={opt.label}
                className={`cd-color-dot cd-color-dot--${opt.value}${draftColor === opt.value ? " on" : ""}`}
                onClick={() => setDraftColor(opt.value)}
              />
            ))}
          </div>
          <button type="submit" className="btn-primary cd-tag-add-btn">
            添加
          </button>
        </form>
        {error && <p className="cd-form-error">{error}</p>}

        <p className="cd-tag-tip">
          删除标签后，原本使用该标签的倒数日会自动归入「其他」。
        </p>

        <div className="modal-actions cd-tag-actions">
          {DEFAULT_COUNTDOWN_TAGS.some((d) => !tags.some((t) => t.id === d.id)) ? (
            <button type="button" className="btn-ghost" onClick={onRestoreDefaults}>
              补回默认标签
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn-ghost" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </Modal>
  );
}
