// Zustand 状态管理：作为 UI 与数据访问层之间的薄状态层。
import { create } from "zustand";
import { transactionRepo } from "../data";
import type { Transaction, Status, Category, TxFields } from "../types/transaction";
import { normalizeDeadline } from "../types/transaction";
import type { ConvertInput, TransactionPatch } from "../data/repository";
import { collectSubtreeIds, mergeSnapshotsForRestore } from "../services/transactionService";
import { pushReminderCards, reminderCardOf } from "../services/reminders";
import type { ReminderCard } from "../services/reminderCards";

// 生成当前 ISO 时间；用于完成时间、归档时间等字段
const nowISO = () => new Date().toISOString();

type TxDraft = TxFields;
function applyTxDefaults(d: TxDraft) {
  return {
    title: d.title,
    note: d.note || null,
    priority: d.priority ?? 1,
    deadline_type: d.deadline_type ?? "none",
    deadline_date: d.deadline_date || null,
    reminder_time: d.reminder_time || null,
  };
}

interface TxStore {
  inbox: Transaction[];
  // 所有未删除且未归档的事务（含已完成未归档，供视图划线虚化与取消勾选）。
  active: Transaction[];
  // 1.1.11：历史记录（所有 status='completed' 且未删除的记录，只读展示）。
  history: Transaction[];
  loading: boolean;
  error: string | null;
  loadInbox: () => Promise<void>;
  loadActive: () => Promise<void>;
  loadHistory: () => Promise<void>;
  addInbox: (title: string, note?: string) => Promise<void>;
  // 1.1.11：物理删除 Inbox 项，返回被删快照供 5 秒撤销条重插。
  removeInbox: (id: number) => Promise<Transaction[]>;
  convertInbox: (id: number, input: ConvertInput) => Promise<void>;
  addChild: (parentId: number, input: TxFields) => Promise<void>;
  updateTx: (id: number, patch: TransactionPatch) => Promise<void>;
  // 列表/树的勾选框：在 completed 与 active 之间切换（Project 子任务即时联动父壳）。
  toggleComplete: (id: number) => Promise<void>;
  // 1.1.11：物理删除（连带整棵子树），返回被删快照列表供 5 秒撤销条重插。
  deleteTx: (id: number) => Promise<Transaction[]>;
  // 1.1.11：撤销物理删除——将快照按原 id 重新插回 SQLite 并刷新列表。
  restoreSnapshots: (rows: Transaction[]) => Promise<void>;
  // 1.1.11：批量归档（写 archived_at 移出工作视图）/ 撤销归档。
  archiveIds: (ids: number[]) => Promise<void>;
  unarchiveIds: (ids: number[]) => Promise<void>;
  createTx: (input: TxFields & { category: Category | null; status?: Status }) => Promise<void>;
  reorder: (ids: number[]) => Promise<void>;
  // 1.1.3：拖拽中 UI 态（TrashDrop 显隐 + 悬停垃圾桶高亮），由拖拽钩子写入。
  dragActive: boolean;
  dragOnTrash: boolean;
  setDragUI: (patch: { active?: boolean; onTrash?: boolean }) => void;
  normalizeDeadlines: () => Promise<void>;
  autoPromoteWaiting: () => Promise<void>;
  checkReminders: () => Promise<void>;
}

export const useTxStore = create<TxStore>((set, get) => ({
  inbox: [],
  active: [],
  history: [],
  loading: false,
  error: null,
  dragActive: false,
  dragOnTrash: false,

  loadInbox: async () => {
    set({ loading: true, error: null });
    try {
      const list = await transactionRepo.list({ status: "inbox" });
      set({ inbox: list, loading: false });
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },

  // 拉取所有未删除且未归档事务（active + 未归档 completed）
  loadActive: async () => {
    set({ loading: true, error: null });
    try {
      const list = await transactionRepo.list({});
      set({ active: list, loading: false });
      await get().normalizeDeadlines();
    } catch (e) {
      set({ error: (e as Error).message, loading: false });
    }
  },

  loadHistory: async () => {
    try {
      const list = await transactionRepo.listHistory();
      set({ history: list });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  addInbox: async (title, note) => {
    try {
      const created = await transactionRepo.create({
        ...applyTxDefaults({ title, note }),
        status: "inbox",
      });
      set({ inbox: [created, ...get().inbox] });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  removeInbox: async (id) => {
    try {
      const removed = await transactionRepo.hardDelete(id);
      const ids = new Set(removed.map((t) => t.id));
      ids.add(id);
      set({ inbox: get().inbox.filter((t) => !ids.has(t.id)) });
      return removed;
    } catch (e) {
      set({ error: (e as Error).message });
      return [];
    }
  },

  convertInbox: async (id, input) => {
    try {
      const converted = await transactionRepo.convertFromInbox(id, input);
      const existing = get().active.some((t) => t.id === id);
      set({
        inbox: get().inbox.filter((t) => t.id !== id),
        active: existing
          ? get().active.map((t) => (t.id === id ? converted : t))
          : [converted, ...get().active],
      });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  addChild: async (parentId, input) => {
    try {
      const created = await transactionRepo.create({
        ...applyTxDefaults({
          title: input.title,
          note: input.note,
          priority: input.priority,
          deadline_type: input.deadline_type,
          deadline_date: input.deadline_date,
          reminder_time: input.reminder_time,
        }),
        category: "next_action",
        status: "active",
        parent_id: parentId,
      });
      // 若父 Project 此前是 completed，新加了未完成子任务则父自动退回 active
      const parent = get().active.find((t) => t.id === parentId);
      let updatedParent: Transaction | null = null;
      if (parent && parent.status === "completed") {
        updatedParent = await transactionRepo.update(parentId, {
          status: "active",
          completed_time: null,
          clear_completed: true,
        });
      }
      set((s) => ({
        active: [
          created,
          ...s.active.map((t) => (updatedParent && t.id === parentId ? updatedParent : t)),
        ],
      }));
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  updateTx: async (id, patch) => {
    const updated = await transactionRepo.update(id, patch);
    set((s) => ({
      active: s.active.map((t) => (t.id === id ? updated : t)),
      inbox: s.inbox.map((t) => (t.id === id ? updated : t)),
    }));
  },

  // 勾选框切换：已完成 ↔ 进行中。
  // 1.1.11（Q10）：Project 子任务全部完成时即时把父 Project 标为 completed；
  // 取消勾选任意子任务时即时把父 Project 退回 active。
  toggleComplete: async (id) => {
    const t = get().active.find((x) => x.id === id);
    if (!t) return;
    const now = nowISO();
    const patch: TransactionPatch =
      t.status === "completed"
        ? { status: "active", completed_time: null, clear_completed: true }
        : { status: "completed", completed_time: now };
    const updated = await transactionRepo.update(id, patch);
    let nextActive = get().active.map((x) => (x.id === id ? updated : x));
    set({ active: nextActive });

    // 若是 Project 子任务，即时同步父 Project 的完成状态
    if (updated.parent_id != null) {
      const parent = nextActive.find((x) => x.id === updated.parent_id);
      if (parent && parent.category === "project") {
        const siblings = nextActive.filter((x) => x.parent_id === parent.id);
        const allDone = siblings.length > 0 && siblings.every((c) => c.status === "completed");
        if (allDone && parent.status !== "completed") {
          const doneParent = await transactionRepo.update(parent.id, {
            status: "completed",
            completed_time: now,
          });
          nextActive = get().active.map((x) => (x.id === parent.id ? doneParent : x));
          set({ active: nextActive });
        } else if (!allDone && parent.status === "completed") {
          const reopenedParent = await transactionRepo.update(parent.id, {
            status: "active",
            completed_time: null,
            clear_completed: true,
          });
          nextActive = get().active.map((x) => (x.id === parent.id ? reopenedParent : x));
          set({ active: nextActive });
        }
      }
    }
  },

  // 1.1.11：物理删除（连带整棵子树），返回删除前的快照列表供 5 秒撤销条重插。
  deleteTx: async (id) => {
    try {
      const removed = await transactionRepo.hardDelete(id);
      const active = get().active;
      const remove = new Set<number>([
        id,
        ...collectSubtreeIds(active, id),
        ...removed.map((t) => t.id),
      ]);
      set({ active: active.filter((t) => !remove.has(t.id)) });
      return removed;
    } catch (e) {
      set({ error: (e as Error).message });
      return [];
    }
  },

  // 1.1.11：撤销物理删除——按原 id（父在前子在后）插回并刷新工作视图。
  restoreSnapshots: async (rows) => {
    if (rows.length === 0) return;
    const ordered = mergeSnapshotsForRestore([rows]);
    await transactionRepo.restoreSnapshots(ordered);
    await Promise.all([get().loadActive(), get().loadInbox()]);
  },

  // 1.1.11：批量归档（写入 archived_at，从工作视图移除，保留在历史中）。
  archiveIds: async (ids) => {
    if (ids.length === 0) return;
    const archivedAt = nowISO();
    await transactionRepo.archiveMany(ids, archivedAt);
    const setIds = new Set(ids);
    set({ active: get().active.filter((t) => !setIds.has(t.id)) });
  },

  // 1.1.11：撤销批量归档（清空 archived_at，恢复回工作视图）。
  unarchiveIds: async (ids) => {
    if (ids.length === 0) return;
    await transactionRepo.unarchiveMany(ids);
    await get().loadActive();
  },

  createTx: async (input) => {
    try {
      const created = await transactionRepo.create({
        ...applyTxDefaults({
          title: input.title,
          note: input.note,
          priority: input.priority,
          deadline_type: input.deadline_type,
          deadline_date: input.deadline_date,
          reminder_time: input.reminder_time,
        }),
        category: input.category,
        status: input.status ?? "active",
      });
      if (input.status === "inbox") {
        set({ inbox: [created, ...get().inbox] });
      } else {
        set({ active: [created, ...get().active] });
      }
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  reorder: async (ids) => {
    try {
      const map = new Map<number, number>();
      for (let idx = 0; idx < ids.length; idx++) {
        await transactionRepo.update(ids[idx], { order_index: idx });
        map.set(ids[idx], idx);
      }
      set((s) => ({
        active: s.active.map((t) =>
          map.has(t.id) ? { ...t, order_index: map.get(t.id)! } : t,
        ),
        inbox: s.inbox.map((t) =>
          map.has(t.id) ? { ...t, order_index: map.get(t.id)! } : t,
        ),
      }));
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },

  setDragUI: (patch) =>
    set((s) => ({
      dragActive: patch.active ?? s.dragActive,
      dragOnTrash: patch.onTrash ?? s.dragOnTrash,
    })),

  normalizeDeadlines: async () => {
    const today = new Date();
    const jobs: Promise<void>[] = [];
    for (const t of get().active) {
      if (
        (t.deadline_type === "date" ||
          t.deadline_type === "tomorrow" ||
          t.deadline_type === "next_week") &&
        t.deadline_date
      ) {
        const norm = normalizeDeadline(t.deadline_type, t.deadline_date, today);
        if (norm.type !== t.deadline_type || norm.date !== t.deadline_date) {
          jobs.push(get().updateTx(t.id, { deadline_type: norm.type, deadline_date: norm.date }));
        }
      }
    }
    await Promise.all(jobs);
    await get().autoPromoteWaiting();
  },

  autoPromoteWaiting: async () => {
    const today = new Date();
    const y = today.getFullYear();
    const m = today.getMonth() + 1;
    const d = today.getDate();
    const todayStr = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const jobs: Promise<void>[] = [];
    for (const t of get().active) {
      const due = t.deadline_date;
      if (
        t.category === "waiting" &&
        t.deadline_type !== "none" &&
        due &&
        due <= todayStr &&
        !t.wait_auto_next
      ) {
        jobs.push(get().updateTx(t.id, { show_in_next: true, wait_auto_next: true }));
      }
    }
    await Promise.all(jobs);
  },

  checkReminders: async () => {
    const now = Date.now();
    const due = get().active.filter(
      (t) =>
        t.status !== "completed" &&
        t.reminder_time &&
        t.reminder_done !== 1 &&
        new Date(t.reminder_time).getTime() <= now,
    );
    const cards: ReminderCard[] = [];
    for (const t of due) {
      set((s) => ({
        active: s.active.map((x) =>
          x.id === t.id ? { ...x, reminder_done: 1, reminder_time: null } : x,
        ),
      }));
      try {
        await get().updateTx(t.id, { reminder_done: 1, clear_reminder: true });
        cards.push(reminderCardOf(t));
      } catch {
        // 写库失败：内存已标记 + 已清，不会重弹
      }
    }
    if (cards.length > 0) {
      try {
        await pushReminderCards(cards);
      } catch {
        // 弹窗创建失败：DB 已标记已弹，本轮不重复
      }
    }
  },
}));
