// 统一编辑弹窗（0.1.19 字段抽离到 TransactionForm）。
// 1.1.11：
//   - 含子树 Project 改类别离开 Project 时直接拦截（不再释放进回收站）；
//   - 删除统一走分级规则：无子树点了就删 + 5 秒撤销条；有子树弹 DeleteSubtreeModal 确认。
import { useMemo, useState } from "react";
import Modal from "./common/Modal";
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
    const changed = !isSameSnapshot(txSnapshotOf(tx), nextSnap);

    if (inbox) {
      await updateTx(tx.id, { title: t, ...notePatch });
    } else if (!v.deadlineInteracted) {
      await updateTx(tx.id, {
        title: t,
        ...notePatch,
        ...catPatch,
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

  const showCategory = !inbox && !hideCategory;
  const showNextToggle =
    !!fromNext && !(tx.category === "next_action" && tx.parent_id === null);

  return (
    <Modal title={inbox ? "编辑灵感" : "编辑事务"} onClose={onClose} closeOnEsc={!confirmSubtree}>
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
        showCategory={showCategory}
        submitLabel="保存"
        onCancel={onClose}
        onSubmit={handleSave}
        parentSelect={
          <div className="field">
            <span>父事务</span>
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
        extraActions={
          <button
            type="button"
            className="btn-danger"
            onClick={handleDeleteClick}
          >
            删除
          </button>
        }
        extraBody={
          showNextToggle ? (
            <div className="field inline-row">
              <span>展示在 Next</span>
              <NextToggleButton t={tx} />
            </div>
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
