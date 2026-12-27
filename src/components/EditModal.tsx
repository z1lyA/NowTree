// 统一编辑弹窗（0.1.19 字段抽离到 TransactionForm）。
// 1.1.11：
//   - 含子树 Project 改类别离开 Project 时直接拦截（不再释放删除）；
//   - 删除统一走分级规则：无子树点了就删 + 5 秒撤销条；有子树弹 DeleteSubtreeModal 确认。
import { useMemo, useState } from "react";
import Modal from "./common/Modal";
import SegmentedControl from "./common/SegmentedControl";
import DeleteSubtreeModal from "./DeleteSubtreeModal";
import TransactionForm, { type TxFormValues } from "./TransactionForm";
import NextToggleButton from "./NextToggleButton";
import { useTxStore } from "../store/useTxStore";
import { normalizeDeadline, resolveDeadline, type Transaction } from "../types/transaction";
import {
  attachToParentPatch,
  buildCategoryPatch,
  collectSubtreeIds,
  isSameSnapshot,
  parentCandidates,
  txSnapshotOf,
  type TxSnapshot,
} from "../services/transactionService";
import { showToast } from "../toast";
import {
  firstDueDateForRule,
  formatRepeatRule,
  parseRepeatRule,
  type RepeatKind,
  type RepeatRule,
} from "../services/habitService";

interface EditModalProps {
  tx: Transaction;
  onClose: () => void;
  inbox?: boolean;
  // 自定义删除行为（Inbox 用 removeInbox 而非 deleteTx），返回被删快照列表
  onDelete?: () => Promise<Transaction[]>;
  hideCategory?: boolean;
  fromNext?: boolean;
}

export default function EditModal({ tx, onClose, inbox, onDelete, hideCategory, fromNext }: EditModalProps) {
  const { updateTx, deleteTx, restoreSnapshots, active } = useTxStore();
  const [confirmSubtree, setConfirmSubtree] = useState(false);
  const [parentId, setParentId] = useState<number | null>(tx.parent_id ?? null);
  const existingRule = useMemo(() => parseRepeatRule(tx.repeat_rule), [tx.repeat_rule]);
  const [repeatKind, setRepeatKind] = useState<"none" | RepeatKind>(existingRule?.kind ?? "none");
  const [repeatCount, setRepeatCount] = useState<number>(existingRule?.count ?? 3);
  const [repeatWeekDays, setRepeatWeekDays] = useState<number[]>(
    existingRule?.kind === "weekly_days" && existingRule.days?.length ? existingRule.days : [1, 3, 5],
  );
  const [repeatMonthDays, setRepeatMonthDays] = useState<string>(
    existingRule?.kind === "monthly_days" && existingRule.days?.length ? existingRule.days.join(",") : "15",
  );
  const parentOptions = useMemo(() => parentCandidates(active, tx.id), [active, tx.id]);
  const descendantCount = useMemo(
    () => (inbox ? 0 : collectSubtreeIds(active, tx.id).length),
    [inbox, active, tx.id],
  );

  async function handleSave(v: TxFormValues) {
    const t = v.title.trim();
    if (!t) return;
    const noteTrim = v.note.trim();
    const notePatch = noteTrim ? { note: noteTrim } : { clear_note: true };

    const attachTo = v.category === "project" && parentId != null ? parentId : null;
    if (attachTo != null) {
      if (active.some((c) => c.parent_id === tx.id)) {
        showToast("该项目下还有子任务，请先处理后再挂到别的项目下");
        return;
      }
      const father = active.find((p) => p.id === attachTo);
      if (
        !father ||
        father.category !== "project" ||
        father.parent_id !== null ||
        father.status === "completed"
      ) {
        showToast("所选父事务已失效，请重新选择");
        return;
      }
    }

    // 1.1.11（Q6）：含子树 Project 离开 Project 时直接拦截
    if (!inbox && tx.category === "project" && v.category !== "project") {
      if (active.some((c) => c.parent_id === tx.id)) {
        showToast("该项目下还有子任务，请先处理后再移动");
        return;
      }
    }

    // 1.3.0：普通任务转习惯（仅拦截含子任务的 Project）
    let nextRule: RepeatRule | null = null;
    if (!inbox && repeatKind !== "none") {
      if (active.some((c) => c.parent_id === tx.id)) {
        showToast("该项目下还有子任务，请先处理后再移动");
        return;
      }
      const slot = existingRule?.defaultSlot ?? tx.time_slot ?? "none";
      if (repeatKind === "daily") {
        nextRule = { kind: "daily", defaultSlot: slot };
      } else if (repeatKind === "weekly_count" || repeatKind === "monthly_count") {
        const max = repeatKind === "weekly_count" ? 7 : 31;
        nextRule = { kind: repeatKind, count: Math.max(1, Math.min(max, Math.round(repeatCount || 1))), defaultSlot: slot };
      } else if (repeatKind === "weekly_days") {
        nextRule = { kind: "weekly_days", days: repeatWeekDays, defaultSlot: slot };
      } else {
        const days = [...new Set(
          repeatMonthDays
            .split(/[,，\s]+/)
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31),
        )].sort((a, b) => a - b);
        nextRule = { kind: "monthly_days", days: days.length ? days : [1], defaultSlot: slot };
      }
    }
    const nextRuleStr = nextRule ? formatRepeatRule(nextRule) : null;
    const repeatPatch = nextRule
      ? {
          category: "next_action" as const,
          clear_parent: tx.parent_id != null ? true : undefined,
          show_in_next: false,
          repeat_rule: nextRuleStr!,
          next_due_date: tx.repeat_rule ? (tx.next_due_date ?? firstDueDateForRule(nextRule)) : firstDueDateForRule(nextRule),
        }
      : tx.repeat_rule
        ? {
            clear_repeat_rule: true,
            clear_next_due_date: true,
            clear_repeat_skips: true,
          }
        : {};

    const catPatch: Partial<Transaction> =
      attachTo != null
        ? attachToParentPatch(tx, attachTo, active)
        : buildCategoryPatch(tx, v.category);

    const dl = v.deadlineInteracted
      ? (() => {
          const norm = normalizeDeadline(
            v.deadlineType,
            v.deadlineType === "date" ? (v.deadlineDate || null) : null,
          );
          const r = resolveDeadline(norm.type, norm.date);
          return { type: r.type, date: r.date };
        })()
      : { type: tx.deadline_type, date: tx.deadline_date };

    const nextSnap: TxSnapshot = inbox
      ? { ...txSnapshotOf(tx), title: t, note: noteTrim || null }
      : {
          title: t,
          note: noteTrim || null,
          category: attachTo != null ? "next_action" : v.category,
          priority: v.priority,
          deadline_type: dl.type,
          deadline_date: dl.date,
          reminder_time: v.reminderTime || null,
          parent_id: attachTo ?? tx.parent_id,
        };
    const changed = !isSameSnapshot(txSnapshotOf(tx), nextSnap) || (nextRuleStr ?? null) !== (tx.repeat_rule ?? null);

    if (inbox) {
      await updateTx(tx.id, { title: t, ...notePatch });
    } else if (!v.deadlineInteracted) {
      await updateTx(tx.id, {
        title: t,
        ...notePatch,
        ...catPatch,
        ...repeatPatch,
        deadline_type: tx.deadline_type,
        deadline_date: tx.deadline_date,
        priority: v.priority,
        reminder_time: v.reminderTime || null,
        clear_reminder: v.reminderTime === "" ? true : undefined,
        reminder_done: 0,
      });
    } else {
      const norm = normalizeDeadline(
        v.deadlineType,
        v.deadlineType === "date" ? (v.deadlineDate || null) : null,
      );
      const dres = resolveDeadline(norm.type, norm.date);
      const deadlineChanged =
        v.deadlineType !== tx.deadline_type ||
        (v.deadlineType === "date" && (v.deadlineDate || "") !== (tx.deadline_date ?? ""));
      await updateTx(tx.id, {
        title: t,
        ...notePatch,
        ...catPatch,
        ...repeatPatch,
        deadline_type: dres.type,
        deadline_date: dres.date,
        priority: v.priority,
        reminder_time: v.reminderTime || null,
        clear_reminder: v.reminderTime === "" ? true : undefined,
        reminder_done: 0,
        ...(deadlineChanged && tx.category === "waiting" ? { wait_auto_next: false } : {}),
      });
    }
    if (changed) {
      showToast("修改已保存");
    }
    onClose();
  }

  async function executeDelete() {
    const removed = onDelete ? await onDelete() : await deleteTx(tx.id);
    setConfirmSubtree(false);
    onClose();
    if (removed.length > 0) {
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
    }
  }

  function handleDeleteClick() {
    if (descendantCount > 0) {
      setConfirmSubtree(true);
      return;
    }
    void executeDelete();
  }

  const isHabitMode = !inbox && repeatKind !== "none";
  const showCategory = !inbox && !hideCategory;
  const showNextToggle =
    !isHabitMode && !!fromNext && !(tx.category === "next_action" && tx.parent_id === null);

  return (
    <Modal title={inbox ? "编辑灵感" : isHabitMode ? "编辑事务（转为习惯）" : "编辑事务"} onClose={onClose} closeOnEsc={!confirmSubtree}>
      <TransactionForm
        initial={{
          title: tx.title,
          note: tx.note ?? "",
          category: tx.category ?? "next_action",
          priority: tx.priority ?? 1,
          deadlineType: tx.deadline_type,
          deadlineDate: tx.deadline_date ?? "",
          reminderTime: tx.reminder_time ?? "",
        }}
        inbox={inbox}
        hideTaskProps={isHabitMode}
        showCategory={showCategory}
        submitLabel="保存"
        onCancel={onClose}
        onSubmit={handleSave}
        parentSelect={
          <div className="field">
            <span className="tx-prop-label">父事务</span>
            <select
              className="deadline-select parent-select"
              value={parentId ?? ""}
              onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">无</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        }
        repeatSlot={
          !inbox ? (
            <div className="field">
              <span className="tx-prop-label">重复</span>
              <button
                type="button"
                className="repeat-toggle-row"
                role="switch"
                aria-checked={false}
                onClick={() => setRepeatKind("daily")}
              >
                <span className="muted">设为习惯</span>
                <span className="switch" aria-hidden="true" />
              </button>
            </div>
          ) : undefined
        }
        footerLeft={
          <button
            type="button"
            className="btn-danger-ghost"
            onClick={handleDeleteClick}
          >
            删除
          </button>
        }
        extraBody={
          !inbox ? (
            <>
              {isHabitMode && (
                <div className="habit-convert-panel">
                  <button
                    type="button"
                    className="repeat-toggle-row repeat-toggle-row--on"
                    role="switch"
                    aria-checked={true}
                    onClick={() => setRepeatKind("none")}
                  >
                    <span>重复（习惯模式）</span>
                    <span className="switch on" aria-hidden="true" />
                  </button>

                  <SegmentedControl
                    ariaLabel="习惯频率模式"
                    stretch
                    value={repeatKind === "weekly_days" || repeatKind === "monthly_days" ? "calendar" : "count"}
                    onChange={(m) => setRepeatKind(m === "calendar" ? "weekly_days" : "daily")}
                    options={[
                      { value: "count", label: "每周期做几次" },
                      { value: "calendar", label: "固定哪几天" },
                    ]}
                  />

                  {repeatKind === "weekly_days" || repeatKind === "monthly_days" ? (
                    <div className="habit-sub-row">
                      <SegmentedControl
                        ariaLabel="固定周期"
                        stretch
                        value={repeatKind}
                        onChange={(v) => setRepeatKind(v)}
                        options={[
                          { value: "weekly_days", label: "每周" },
                          { value: "monthly_days", label: "每月" },
                        ]}
                      />
                      {repeatKind === "weekly_days" ? (
                        <div className="habit-weekdays">
                          {[
                            [1, "一"],
                            [2, "二"],
                            [3, "三"],
                            [4, "四"],
                            [5, "五"],
                            [6, "六"],
                            [7, "日"],
                          ].map(([v, lbl]) => (
                            <button
                              key={v}
                              type="button"
                              className={`habit-day-btn ${repeatWeekDays.includes(v as number) ? "active" : ""}`}
                              onClick={() =>
                                setRepeatWeekDays((prev) =>
                                  prev.includes(v as number)
                                    ? prev.length > 1
                                      ? prev.filter((x) => x !== v)
                                      : prev
                                    : [...prev, v as number].sort((a, b) => a - b),
                                )
                              }
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="habit-count-input">
                          <input
                            type="text"
                            value={repeatMonthDays}
                            onChange={(e) => setRepeatMonthDays(e.target.value)}
                            placeholder="1,15"
                          />
                          <span>号</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="habit-sub-row">
                      <SegmentedControl
                        ariaLabel="重复周期"
                        stretch
                        value={repeatKind}
                        onChange={(v) => setRepeatKind(v)}
                        options={[
                          { value: "daily", label: "每天" },
                          { value: "weekly_count", label: "每周" },
                          { value: "monthly_count", label: "每月" },
                        ]}
                      />
                      {repeatKind !== "daily" && (
                        <div className="habit-count-input">
                          <input
                            type="number"
                            min={1}
                            max={repeatKind === "weekly_count" ? 7 : 31}
                            value={repeatCount}
                            onChange={(e) => setRepeatCount(Number(e.target.value))}
                          />
                          <span>次</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              {showNextToggle && (
                <div className="field inline-row">
                  <span>展示在 Next</span>
                  <NextToggleButton t={tx} />
                </div>
              )}
            </>
          ) : undefined
        }
      />
      {confirmSubtree && (
        <DeleteSubtreeModal
          title={tx.title}
          descendantCount={descendantCount}
          onCancel={() => setConfirmSubtree(false)}
          onConfirm={() => void executeDelete()}
        />
      )}
    </Modal>
  );
}
