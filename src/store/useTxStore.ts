// Zustand 状态管理：作为 UI 与数据访问层之间的薄状态层。
import { create } from "zustand";
import { transactionRepo } from "../data";
import type { Transaction, Status, Category, TxFields, TimeSlot } from "../types/transaction";
import { normalizeDeadline } from "../types/transaction";
import type { ConvertInput, TransactionPatch } from "../data/repository";
import { collectSubtreeIds, mergeSnapshotsForRestore } from "../services/transactionService";
import {
  computeNextDueAfterComplete,
  computeNextDueAfterSkip,
  fmtLocalDate,
  habitCompletionRowsOnDay,
  isHabitDueToday,
  isHabitTx,
  parseRepeatRule,
  parseSkips,
  serializeSkips,
} from "../services/habitService";
import { removeFromFocusList } from "../utils/focusList";
import { pushReminderCards, reminderCardOf } from "../services/reminders";
import type { ReminderCard } from "../services/reminderCards";
import { showToast } from "../toast";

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
  // 1.5.0 / 1.7.0：月度尤加利树微动效触发键（ADR-0003：任意正向完成均触发摇曳与氛围轻脉冲；撤销/跳过/重载不递增）。
  treePulseKey: number;
  treeAmbientPulseKey: number;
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
  // 1.3.0：一刀切完成（带 5 秒撤销 toast）；习惯隐身并写历史；Project 子任务保留进度、全完自动归档。
  toggleComplete: (id: number) => Promise<void>;
  // 1.3.0：日历型习惯跳过本次（带 5 秒撤销）。
  skipHabit: (id: number) => Promise<void>;
  // 1.5.0：近 7 天习惯补勾 / 取消（零数据库迁移，仅增删历史打卡行，必要时同步今日 next_due_date）。
  toggleHabitDay: (habitId: number, dayKey: string) => Promise<"added" | "removed" | "noop">;
  // 1.1.11：物理删除（连带整棵子树），返回被删快照列表供 5 秒撤销条重插。
  deleteTx: (id: number) => Promise<Transaction[]>;
  // 1.1.11：撤销物理删除——将快照按原 id 重新插回 SQLite 并刷新列表。
  restoreSnapshots: (rows: Transaction[]) => Promise<void>;
  // 1.1.11：批量归档（写 archived_at 移出工作视图）/ 撤销归档。
  archiveIds: (ids: number[]) => Promise<void>;
  unarchiveIds: (ids: number[]) => Promise<void>;
  createTx: (
    input: TxFields & {
      category: Category | null;
      status?: Status;
      time_slot?: TimeSlot;
      repeat_rule?: string | null;
      next_due_date?: string | null;
    },
  ) => Promise<void>;
  reorder: (ids: number[]) => Promise<void>;
  // 1.3.0：Next 视图专用排序（写 next_order_index，不覆盖 Project 子任务 order_index）
  // 支持可选 slotChange：跨栏拖入时段时与 next_order_index 同帧乐观更新，避免先置顶再瞬移。
  reorderNext: (
    ids: number[],
    slotChange?: { id: number; time_slot: TimeSlot },
  ) => Promise<void>;
  // 1.1.3 / 1.5.0：拖拽中 UI 态（TrashDrop / NextDrop / FocusDrop 显隐与高亮），由拖拽钩子写入。
  dragActive: boolean;
  dragOnTrash: boolean;
  dragOnFocus: boolean;
  dragShowNext: boolean;
  dragOnNext: boolean;
  setDragUI: (patch: {
    active?: boolean;
    onTrash?: boolean;
    onFocus?: boolean;
    showNext?: boolean;
    onNext?: boolean;
  }) => void;
  // 1.5.0：全局当前本地日期键 YYYY-MM-DD（跨零点 / 休眠唤醒后由 useDayRollover 自动刷新）。
  todayKey: string;
  rolloverDay: () => Promise<boolean>;
  normalizeDeadlines: () => Promise<void>;
  autoPromoteWaiting: () => Promise<void>;
  checkReminders: () => Promise<void>;
}

export const useTxStore = create<TxStore>((set, get) => ({
  inbox: [],
  active: [],
  history: [],
  treePulseKey: 0,
  treeAmbientPulseKey: 0,
  loading: false,
  error: null,
  dragActive: false,
  dragOnTrash: false,
  dragOnFocus: false,
  dragShowNext: false,
  dragOnNext: false,
  todayKey: fmtLocalDate(new Date()),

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
    const prevParentId = get().active.find((t) => t.id === id)?.parent_id ?? null;
    const updated = await transactionRepo.update(id, patch);
    set((s) => ({
      active: s.active.map((t) => (t.id === id ? updated : t)),
      inbox: s.inbox.map((t) => (t.id === id ? updated : t)),
    }));
    // 1.3.4：若子事务离开原父 Project（改父或脱离），原父若只剩已完成子任务则自动整组完成并归档
    const parentChanged =
      prevParentId != null &&
      (patch.clear_parent || (patch.parent_id !== undefined && patch.parent_id !== prevParentId));
    if (parentChanged && prevParentId != null) {
      const parent = get().active.find((x) => x.id === prevParentId && x.category === "project");
      if (parent) {
        const siblings = get().active.filter((x) => x.parent_id === parent.id);
        if (siblings.length > 0 && siblings.every((c) => c.status === "completed")) {
          const now = nowISO();
          await transactionRepo.update(parent.id, { status: "completed", completed_time: now });
          const groupIds = [parent.id, ...siblings.map((c) => c.id)];
          await get().archiveIds(groupIds);
          for (const gid of groupIds) removeFromFocusList(gid);
          await get().loadHistory();
          showToast("原项目已完成", {
            label: "撤销",
            onClick: async () => {
              await get().unarchiveIds(groupIds);
              await get().updateTx(parent.id, { status: "active", clear_completed: true });
              await get().updateTx(id, { parent_id: prevParentId });
              await get().loadHistory();
            },
          });
        }
      }
    }
  },

  // 1.3.0：一刀切完成（带 5 秒撤销 toast）。
  // - 习惯：写入一条已归档 completed 打卡记录进历史，原习惯推进 next_due_date 并恢复规则默认时段。
  // - Project 子任务：保留在 Project 视图展示进度，禁用原地取消；全部子任务完成时整项目自动归档。
  // - 普通顶层事务：直接写 status='completed' + archived_at 移出工作视图。
  toggleComplete: async (id) => {
    const t = get().active.find((x) => x.id === id);
    if (!t) return;
    const now = nowISO();

    // 1. 习惯打卡
    if (isHabitTx(t)) {
      const rule = parseRepeatRule(t.repeat_rule)!;
      const prevDue = t.next_due_date;
      const prevSlot = t.time_slot;
      const logRow = await transactionRepo.create({
        title: t.title,
        note: t.note,
        category: "next_action",
        status: "completed",
        parent_id: t.id,
        time_slot: t.time_slot,
        repeat_rule: t.repeat_rule,
        completed_time: now,
        archived_at: now,
      });
      const nextHistory = [logRow, ...get().history];
      const nextDue = computeNextDueAfterComplete(t, nextHistory, new Date());
      const updatedHabit = await transactionRepo.update(t.id, {
        next_due_date: nextDue,
        time_slot: rule.defaultSlot,
      });
      removeFromFocusList(t.id);
      set((s) => ({
        active: s.active.map((x) => (x.id === t.id ? updatedHabit : x)),
        history: nextHistory,
        // ADR-0003：习惯打卡同样触发轻量摇曳与氛围脉冲，但树体生长仍由 filterTreeRows 排除习惯
        treePulseKey: s.treePulseKey + 1,
        treeAmbientPulseKey: s.treeAmbientPulseKey + 1,
      }));
      showToast("已完成", {
        label: "撤销",
        onClick: async () => {
          await transactionRepo.hardDelete(logRow.id);
          await get().updateTx(t.id, {
            ...(prevDue ? { next_due_date: prevDue } : { clear_next_due_date: true }),
            time_slot: prevSlot,
          });
          await get().loadHistory();
        },
      });
      return;
    }

    // 2. Project 子任务（特例：不允许原地取消，只能通过 5 秒撤销条撤回）
    if (t.parent_id != null) {
      if (t.status === "completed") return;
      const prevShowInNext = t.show_in_next;
      const updated = await transactionRepo.update(id, {
        status: "completed",
        completed_time: now,
        show_in_next: false,
      });
      const nextActive = get().active.map((x) => (x.id === id ? updated : x));
      set({ active: nextActive });

      const parent = nextActive.find((x) => x.id === updated.parent_id);
      if (parent && parent.category === "project") {
        const siblings = nextActive.filter((x) => x.parent_id === parent.id);
        const allDone = siblings.length > 0 && siblings.every((c) => c.status === "completed");
        if (allDone) {
          await transactionRepo.update(parent.id, {
            status: "completed",
            completed_time: now,
          });
          const groupIds = [parent.id, ...siblings.map((c) => c.id)];
          await get().archiveIds(groupIds);
          for (const gid of groupIds) removeFromFocusList(gid);
          await get().loadHistory();
          // 仅对这次正向完成的子任务轻摇并轻脉冲氛围层一次，父项目自动完结不叠加触发
          set((s) => ({
            treePulseKey: s.treePulseKey + 1,
            treeAmbientPulseKey: s.treeAmbientPulseKey + 1,
          }));
          showToast("项目已完成", {
            label: "撤销",
            onClick: async () => {
              await get().unarchiveIds(groupIds);
              await get().updateTx(parent.id, {
                status: "active",
                clear_completed: true,
              });
              await get().updateTx(id, {
                status: "active",
                clear_completed: true,
                show_in_next: prevShowInNext,
              });
              await get().loadHistory();
            },
          });
          return;
        }
      }
      removeFromFocusList(id);
      await get().loadHistory();
      set((s) => ({
        treePulseKey: s.treePulseKey + 1,
        treeAmbientPulseKey: s.treeAmbientPulseKey + 1,
      }));
      showToast("已完成", {
        label: "撤销",
        onClick: async () => {
          await get().updateTx(id, {
            status: "active",
            clear_completed: true,
            show_in_next: prevShowInNext,
          });
          await get().loadHistory();
        },
      });
      return;
    }

    // 3. 普通顶层事务：一刀切直接归档移出列表 + 5 秒撤销
    if (t.status === "completed") return;
    await transactionRepo.update(id, {
      status: "completed",
      completed_time: now,
      archived_at: now,
    });
    set((s) => ({ active: s.active.filter((x) => x.id !== id) }));
    removeFromFocusList(id);
    await get().loadHistory();
    set((s) => ({ treePulseKey: s.treePulseKey + 1, treeAmbientPulseKey: s.treeAmbientPulseKey + 1 }));
    showToast("已完成", {
      label: "撤销",
      onClick: async () => {
        await transactionRepo.update(id, {
          status: "active",
          clear_completed: true,
          clear_archived: true,
        });
        await Promise.all([get().loadActive(), get().loadHistory()]);
      },
    });
  },

  skipHabit: async (id) => {
    const t = get().active.find((x) => x.id === id);
    if (!t) return;
    const rule = parseRepeatRule(t.repeat_rule);
    if (!rule) return;
    const today = fmtLocalDate(new Date());
    const prevSkips = t.repeat_skips;
    const prevDue = t.next_due_date;
    const prevSlot = t.time_slot;
    // 每日与日历型需要记录跳过日期以保护连击；周/月次数型仅推到明天隐身，不改目标
    const recordSkip =
      rule.kind === "daily" || rule.kind === "weekly_days" || rule.kind === "monthly_days";
    const nextSkips = recordSkip
      ? serializeSkips([...parseSkips(t.repeat_skips), today])
      : t.repeat_skips;
    const nextDue = computeNextDueAfterSkip(rule, new Date());
    const updated = await transactionRepo.update(id, {
      ...(nextSkips ? { repeat_skips: nextSkips } : { clear_repeat_skips: true }),
      next_due_date: nextDue,
      time_slot: rule.defaultSlot,
    });
    set((s) => ({ active: s.active.map((x) => (x.id === id ? updated : x)) }));
    removeFromFocusList(id);
    showToast("已跳过今日", {
      label: "撤销",
      onClick: async () => {
        await get().updateTx(id, {
          ...(prevSkips ? { repeat_skips: prevSkips } : { clear_repeat_skips: true }),
          ...(prevDue ? { next_due_date: prevDue } : { clear_next_due_date: true }),
          time_slot: prevSlot,
        });
      },
    });
  },

  // 1.5.0：习惯近 7 天一键补勾 / 取消打卡（写历史记录不影响月度尤加利树，仅今日补勾会触发暖日微动效）
  toggleHabitDay: async (habitId, dayKey) => {
    const habit = get().active.find((x) => x.id === habitId);
    if (!habit || !isHabitTx(habit)) return "noop";
    const rule = parseRepeatRule(habit.repeat_rule)!;
    const todayKey = get().todayKey;
    const matches = habitCompletionRowsOnDay(habitId, get().history, dayKey).filter(
      (r) => r.id !== habitId,
    );

    if (matches.length > 0) {
      await Promise.all(matches.map((r) => transactionRepo.hardDelete(r.id)));
      const removedIds = new Set(matches.map((r) => r.id));
      let updatedHabit: Transaction | null = null;
      if (dayKey === todayKey && habit.next_due_date && habit.next_due_date > todayKey) {
        updatedHabit = await transactionRepo.update(habit.id, { next_due_date: todayKey });
      }
      set((s) => ({
        history: s.history.filter((r) => !removedIds.has(r.id)),
        active: updatedHabit
          ? s.active.map((x) => (x.id === habit.id ? updatedHabit : x))
          : s.active,
      }));
      return "removed";
    }

    const completedAt =
      dayKey === todayKey ? nowISO() : new Date(`${dayKey}T12:00:00`).toISOString();
    const logRow = await transactionRepo.create({
      title: habit.title,
      note: habit.note,
      category: "next_action",
      status: "completed",
      parent_id: habit.id,
      time_slot: rule.defaultSlot,
      repeat_rule: habit.repeat_rule,
      completed_time: completedAt,
      archived_at: completedAt,
    });
    const nextHistory = [logRow, ...get().history];
    const skips = parseSkips(habit.repeat_skips);
    const skipChanged = skips.includes(dayKey);
    const nextSkips = skipChanged
      ? serializeSkips(skips.filter((d) => d !== dayKey))
      : habit.repeat_skips;

    let updatedHabit: Transaction | null = null;
    if (dayKey === todayKey) {
      const nextDue = computeNextDueAfterComplete(
        habit,
        nextHistory,
        new Date(`${todayKey}T12:00:00`),
      );
      updatedHabit = await transactionRepo.update(habit.id, {
        next_due_date: nextDue,
        time_slot: rule.defaultSlot,
        ...(skipChanged
          ? nextSkips
            ? { repeat_skips: nextSkips }
            : { clear_repeat_skips: true }
          : {}),
      });
    } else if (skipChanged) {
      updatedHabit = await transactionRepo.update(
        habit.id,
        nextSkips ? { repeat_skips: nextSkips } : { clear_repeat_skips: true },
      );
    }

    if (dayKey === todayKey && updatedHabit && !isHabitDueToday(updatedHabit, todayKey)) {
      removeFromFocusList(habit.id);
    }
    set((s) => ({
      history: nextHistory,
      active: updatedHabit
        ? s.active.map((x) => (x.id === habit.id ? updatedHabit : x))
        : s.active,
      ...(dayKey === todayKey
        ? {
            treePulseKey: s.treePulseKey + 1,
            treeAmbientPulseKey: s.treeAmbientPulseKey + 1,
          }
        : {}),
    }));
    return "added";
  },

  // 1.1.11：物理删除（连带整棵子树），返回删除前的快照列表供 5 秒撤销条重插。
  deleteTx: async (id) => {
    try {
      const prevParentId = get().active.find((t) => t.id === id)?.parent_id ?? null;
      const removed = await transactionRepo.hardDelete(id);
      const active = get().active;
      const remove = new Set<number>([
        id,
        ...collectSubtreeIds(active, id),
        ...removed.map((t) => t.id),
      ]);
      const nextActive = active.filter((t) => !remove.has(t.id));
      set({ active: nextActive });
      // 1.3.4：若删除最后一个未完成子任务后，原父只剩已完成子任务，自动完成并归档原父项目
      if (prevParentId != null) {
        const parent = nextActive.find((x) => x.id === prevParentId && x.category === "project");
        if (parent) {
          const siblings = nextActive.filter((x) => x.parent_id === parent.id);
          if (siblings.length > 0 && siblings.every((c) => c.status === "completed")) {
            const now = nowISO();
            await transactionRepo.update(parent.id, { status: "completed", completed_time: now });
            await get().archiveIds([parent.id, ...siblings.map((c) => c.id)]);
            await get().loadHistory();
          }
        }
      }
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
        time_slot: input.time_slot ?? "none",
        repeat_rule: input.repeat_rule ?? null,
        next_due_date: input.next_due_date ?? null,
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

  reorderNext: async (ids, slotChange) => {
    const prevActive = get().active;
    const prevById = new Map(prevActive.map((t) => [t.id, t]));
    const orderMap = new Map<number, number>();
    for (let idx = 0; idx < ids.length; idx++) {
      orderMap.set(ids[idx], idx);
    }

    // 同帧乐观合入 time_slot 与 next_order_index，避免跨栏时先按旧序号置顶再跳回目标位置
    set((s) => ({
      active: s.active.map((t) => {
        const nextIdx = orderMap.get(t.id);
        const slotPatch = slotChange && t.id === slotChange.id ? slotChange.time_slot : undefined;
        if (nextIdx === undefined && slotPatch === undefined) return t;
        return {
          ...t,
          ...(nextIdx !== undefined ? { next_order_index: nextIdx } : {}),
          ...(slotPatch !== undefined ? { time_slot: slotPatch } : {}),
        };
      }),
    }));

    try {
      const jobs: Promise<unknown>[] = [];
      for (let idx = 0; idx < ids.length; idx++) {
        const id = ids[idx];
        const prev = prevById.get(id);
        const isSlotTarget = slotChange?.id === id;
        const orderChanged = prev?.next_order_index !== idx;
        if (!isSlotTarget && !orderChanged) continue;
        jobs.push(
          transactionRepo.update(id, {
            next_order_index: idx,
            ...(isSlotTarget ? { time_slot: slotChange!.time_slot } : {}),
          }),
        );
      }
      if (slotChange && !orderMap.has(slotChange.id)) {
        jobs.push(transactionRepo.update(slotChange.id, { time_slot: slotChange.time_slot }));
      }
      await Promise.all(jobs);
    } catch (e) {
      set({ active: prevActive, error: (e as Error).message });
      showToast("排序保存失败，请稍后重试");
    }
  },

  setDragUI: (patch) =>
    set((s) => ({
      dragActive: patch.active ?? s.dragActive,
      dragOnTrash: patch.onTrash ?? s.dragOnTrash,
      dragOnFocus: patch.onFocus ?? s.dragOnFocus,
      dragShowNext: patch.showNext ?? s.dragShowNext,
      dragOnNext: patch.onNext ?? s.dragOnNext,
    })),

  rolloverDay: async () => {
    const nextKey = fmtLocalDate(new Date());
    if (nextKey === get().todayKey) return false;
    set({ todayKey: nextKey });
    // 跨天时重新拉取三路数据（loadActive 内部会顺带执行 normalizeDeadlines → autoPromoteWaiting）
    await Promise.all([get().loadActive(), get().loadInbox(), get().loadHistory()]);
    return true;
  },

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
