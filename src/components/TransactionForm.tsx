// 新增 / 编辑弹窗共用的字段表单（0.1.19 抽离，消除 AddModal / EditModal 的字段重复）。
// 本组件只负责：渲染字段 + 收集字段值 + 基本的「标题非空 / 防重复提交」校验，
// 并通过 onSubmit 回调把值交出去；store 的写入（createTx / updateTx）、日期归一、
// clear_reminder 标志等「保存时的业务逻辑」由外层弹窗处理。
import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  PRIORITY_MAX,
  CATEGORIES,
  CATEGORY_LABELS,
  deadlineOptionLabel,
  normalizeDeadline,
  resolveDeadline,
  todayStr,
  type Category,
  type DeadlineType,
} from "../types/transaction";
import { SEG_THUMB_SPRING, UI_EASE } from "../utils/motion";
import { showToast } from "../toast";
import Icon from "./common/Icon";
import SegmentedControl from "./common/SegmentedControl";
import { ReminderTimePopover } from "./TimeWheel";

export interface TxFormValues {
  title: string;
  note: string;
  category: Category;
  priority: number;
  deadlineType: DeadlineType;
  deadlineDate: string;
  reminderTime: string;
  // 1.0.2 优化：用户是否动过「时间要求」那一栏。保存时据此决定
  // 原样回写还是重算，并据此把关「过期拦截」toast。表单内部用 state 管理，initial 不需传。
  deadlineInteracted?: boolean;
}

interface TransactionFormProps {
  initial: TxFormValues;
  // inbox：仅 标题 + 备注（与 Inbox 收集语义一致），隐藏类型/优先级/时间要求/提醒。
  inbox?: boolean;
  // 是否显示「类型」分段选择（编辑弹窗在非 inbox 且非 hideCategory 时为 true）。
  showCategory?: boolean;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (v: TxFormValues) => void | Promise<void>;
  // Footer 左侧槽（如编辑弹窗的「删除」、批量添加子事项的「完成」）。
  footerLeft?: ReactNode;
  // 额外字段插槽（如 ConvertModal 的「父事务」选择器），仅在 category==="project" 时渲染。
  parentSelect?: ReactNode;
  // 额外字段插槽（如 EditModal 的「重复」下拉），与「优先级」并排组成双列属性网格。
  repeatSlot?: ReactNode;
  // 转习惯互斥：为 true 时隐藏类型 / 优先级 / 时间要求 / 提醒 / 父事务，只留标题 + 备注 + extraBody。
  hideTaskProps?: boolean;
  // 额外字段插槽（如 EditModal 的「重复细化参数 / 展示在 Next」开关），渲染在属性网格之后、Footer 之前。
  extraBody?: ReactNode;
  // 批量场景：值变化时把字段重置回 initial（如 AddChildModal 的「添加并继续」）。
  resetKey?: number;
}

const DEADLINES: DeadlineType[] = ["none", "today", "tomorrow", "week", "next_week", "month", "date"];

function formatReminder(iso: string) {
  return iso.replace("T", " ");
}

// 程序化打开原生日期/时间选择器（必须在用户手势内调用）
function openPicker(ref: React.RefObject<HTMLInputElement>) {
  const el = ref.current;
  if (!el) return;
  try {
    el.showPicker();
  } catch {
    try {
      el.focus();
      el.click();
    } catch {
      /* 不支持则忽略 */
    }
  }
}

export default function TransactionForm({
  initial,
  inbox,
  showCategory,
  submitLabel,
  onCancel,
  onSubmit,
  footerLeft,
  parentSelect,
  repeatSlot,
  hideTaskProps,
  extraBody,
  resetKey,
}: TransactionFormProps) {
  const [title, setTitle] = useState(initial.title);
  const [note, setNote] = useState(initial.note);
  const [category, setCategory] = useState<Category>(initial.category);
  const [priority, setPriority] = useState<number>(initial.priority);
  const [deadlineType, setDeadlineType] = useState<DeadlineType>(initial.deadlineType);
  const [deadlineDate, setDeadlineDate] = useState(initial.deadlineDate);
  const [reminderTime, setReminderTime] = useState(initial.reminderTime);
  const [deadlineInteracted, setDeadlineInteracted] = useState(false);
  const [reminderInteracted, setReminderInteracted] = useState(false);
  const [reminderOpen, setReminderOpen] = useState(false);
  const savingRef = useRef(false);
  const dateRef = useRef<HTMLInputElement>(null);

  // 1.0.2 优化：编辑已逾期项时，时间要求下拉「伪装」显示成「无」，但内部 deadlineType 仍保留真实值，
  // 不触碰数据 → 列表中的逾期红标照常保留；用户一旦操作该栏（deadlineInteracted）即解除伪装、走真实逻辑。
  // 新建场景 initial 无逾期项，isInitialOverdue 恒为 false，伪装不触发，行为不变。
  const isInitialOverdue =
    initial.deadlineType !== "none" && !!initial.deadlineDate && initial.deadlineDate < todayStr();
  const displayDeadlineType = !deadlineInteracted && isInitialOverdue ? "none" : deadlineType;

  // 批量添加场景：resetKey 递增时把字段重置回 initial（不清空父级状态，如 AddChildModal 的 batchId）。
  useEffect(() => {
    setTitle(initial.title);
    setNote(initial.note);
    setCategory(initial.category);
    setPriority(initial.priority);
    setDeadlineType(initial.deadlineType);
    setDeadlineDate(initial.deadlineDate);
    setReminderTime(initial.reminderTime);
    setDeadlineInteracted(false);
    setReminderInteracted(false);
    setReminderOpen(false);
    savingRef.current = false;
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    if (savingRef.current) return;
    const t = title.trim();
    if (!t) return;
    // 1.0.2 优化：非 inbox 项若设了早于今天的"时间要求"则拦截保存，弹 toast 轻提示并引导重选，
    // 避免存入过去日期导致 waiting 瞬间误进 Next。**仅当用户动过时间要求那栏才校验**
    // ——否则打开一个有过去日期的逾期项（如昨天选的本日）只改个备注保存，会被误拦，违背"打开看一眼不改动数据"。
    if (!inbox && deadlineInteracted) {
      const norm = normalizeDeadline(
        deadlineType,
        deadlineType === "date" ? (deadlineDate || null) : null,
      );
      const dl = resolveDeadline(norm.type, norm.date);
      if (dl.date && dl.date < todayStr()) {
        showToast("你设置的时间已过期，请重新设置");
        return;
      }
    }
    // 1.1.0：提醒时间同样禁止设成过去（照搬时间要求的「过期拦截」；仅当用户动过提醒栏才校验，
    //     避免打开一个已有过去提醒的项只改备注就被误拦）。
    if (!inbox && reminderInteracted && reminderTime) {
      if (new Date(reminderTime).getTime() <= Date.now()) {
        showToast("你设置的提醒时间已过期，请重新设置");
        return;
      }
    }
    savingRef.current = true;
    try {
      await onSubmit({
        title: t,
        note: note.trim(),
        category,
        priority,
        deadlineType,
        deadlineDate,
        reminderTime,
        deadlineInteracted,
      });
    } finally {
      savingRef.current = false;
    }
  }

  function handleNoteKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.shiftKey)) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? note.length;
      const end = el.selectionEnd ?? note.length;
      const v = note.slice(0, start) + "\n" + note.slice(end);
      setNote(v);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + 1;
      });
    } else if (e.key === "Enter" && !e.ctrlKey && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  function handleDeadlineChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const val = e.target.value as DeadlineType;
    setDeadlineType(val);
    setDeadlineInteracted(true);
    if (val === "date") openPicker(dateRef);
  }

  function clearDeadline() {
    setDeadlineType("none");
    setDeadlineDate("");
    setDeadlineInteracted(true);
  }

  function handleReminderSelect(val: string) {
    setReminderTime(val);
    setReminderInteracted(true);
  }

  const showProps = !inbox && !hideTaskProps;
  const priThumbId = `tx-pri-thumb-${useId()}`;

  return (
    <div className="tx-canvas-form">
      <div className="tx-form-primary">
        <input
          className="tx-form-title-input"
          aria-label="标题"
          placeholder="事务标题"
          value={title}
          autoFocus
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submit();
            }
          }}
        />
        <textarea
          className="tx-form-note-input"
          aria-label="备注"
          placeholder="添加备注…"
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={handleNoteKeyDown}
        />
      </div>

      {/* 方案 B：重复开关固定在分割线正下方（动态属性区上方），切换习惯模式时 0px 位移 */}
      {repeatSlot && <div className="tx-repeat-anchor">{repeatSlot}</div>}

      <AnimatePresence mode="wait" initial={false}>
        {showProps ? (
          <motion.div
            key="task-props"
            className="tx-prop-rows"
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ duration: 0.14, ease: UI_EASE }}
          >
            {showCategory && (
              <div className="tx-b-row">
                <span className="tx-b-label">类型</span>
                <SegmentedControl
                  ariaLabel="事务类型"
                  size="sm"
                  stretch
                  value={category}
                  onChange={setCategory}
                  options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
                />
              </div>
            )}

            {/* parentSelect 插槽：如 ConvertModal / EditModal 的「父事务」选择器，仅 project 类型时渲染 */}
            {showCategory && category === "project" && parentSelect}

            <div className="tx-b-row">
              <span className="tx-b-label">优先级</span>
              <div className="pri-rail" role="radiogroup" aria-label="优先级">
                {Array.from({ length: PRIORITY_MAX }, (_, i) => i + 1).map((p) => {
                  const active = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`pri-chip pri-${p} ${active ? "on" : ""}`}
                      onClick={() => setPriority(p)}
                      title={`优先级 ${p}`}
                    >
                      {active && (
                        <motion.span
                          layoutId={priThumbId}
                          className="pri-chip-thumb"
                          transition={SEG_THUMB_SPRING}
                          aria-hidden="true"
                        />
                      )}
                      <span className="pri-chip-inner">
                        <span className="pri-dot" aria-hidden="true" />
                        <span className="num">{p}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="tx-b-split-row">
              <div className="tx-b-row tx-b-row--compact">
                <span className="tx-b-label">时间要求</span>
                <div className="reminder-picker">
                  <select
                    className="deadline-select tx-b-pill-select"
                    value={displayDeadlineType}
                    onChange={handleDeadlineChange}
                  >
                    {DEADLINES.map((d) => (
                      <option key={d} value={d}>
                        {deadlineOptionLabel(d)}
                      </option>
                    ))}
                  </select>
                  <input
                    ref={dateRef}
                    type="date"
                    className="reminder-input-hidden"
                    value={deadlineDate}
                    onChange={(e) => {
                      setDeadlineDate(e.target.value);
                      setDeadlineInteracted(true);
                    }}
                  />
                  {displayDeadlineType === "date" && deadlineDate && (
                    <>
                      <span className="reminder-value num" onClick={() => openPicker(dateRef)}>
                        {deadlineDate}
                      </span>
                      <button type="button" className="reminder-clear-btn" aria-label="清除日期" onClick={clearDeadline}>
                        <Icon name="close" size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="tx-b-row tx-b-row--compact">
                <span className="tx-b-label">提醒时间</span>
                <div className="reminder-picker">
                  <button
                    type="button"
                    className="reminder-trigger tx-b-pill-trigger"
                    title="选择提醒时间"
                    aria-label="选择提醒时间"
                    onClick={() => setReminderOpen((o) => !o)}
                  >
                    <Icon name="calendar" size={14} />
                    <span className={reminderTime ? "num" : "muted"}>
                      {reminderTime ? formatReminder(reminderTime) : "未设置"}
                    </span>
                  </button>
                  {reminderTime && (
                    <button
                      type="button"
                      className="reminder-clear-btn"
                      title="清除提醒"
                      aria-label="清除提醒"
                      onClick={() => setReminderTime("")}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  )}
                  {reminderOpen && (
                    <ReminderTimePopover
                      value={reminderTime}
                      minDate={todayStr()}
                      onChange={handleReminderSelect}
                      onClose={() => setReminderOpen(false)}
                    />
                  )}
                </div>
              </div>
            </div>

            {extraBody}
          </motion.div>
        ) : (
          extraBody && (
            <motion.div
              key="habit-props"
              className="tx-prop-rows"
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={{ duration: 0.14, ease: UI_EASE }}
            >
              {extraBody}
            </motion.div>
          )
        )}
      </AnimatePresence>

      <div className="ui-modal-footer">
        <div className="ui-modal-footer-left">{footerLeft}</div>
        <div className="ui-modal-footer-right">
          <button type="button" className="btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={submit}
            disabled={!title.trim()}
            onKeyDown={(e) => {
              // 0.1.20：显式支持「回车保存」——焦点落在保存按钮上时，回车直接保存。
              // preventDefault 阻止浏览器默认的「回车=点击」，避免重复提交（submit 内部有 savingRef 兜底）。
              if (e.key === "Enter" && !e.ctrlKey && !e.shiftKey) {
                e.preventDefault();
                submit();
              }
            }}
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
