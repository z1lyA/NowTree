// 1.8.0：倒数日独立薄状态层（Zustand），完全隔离于 useTxStore。
import { create } from "zustand";
import { countdownRepo } from "../data";
import {
  computeGroupReorderUpdates,
  countdownReminderKey,
  getDueCountdownReminders,
  shouldResetCountdownRemindKey,
  sortCountdowns,
} from "../services/countdownService";
import { countdownReminderCardOf, pushReminderCards } from "../services/reminders";
import { loadCountdownTags, resolveCountdownTag } from "../utils/countdownTags";
import type {
  CountdownPatch,
  NewCountdownInput,
} from "../data/countdownRepository";
import type { Countdown } from "../types/countdown";
import { showToast } from "../toast";

// 会话级已投递提醒键集合：避免 30s 扫描重复发卡刷屏；重启后若用户仍未点「知道了」会再提醒。
const sentCountdownReminderKeys = new Set<string>();

function clearSentKeysForItem(id: number): void {
  const prefix = `countdown:${id}:`;
  for (const k of [...sentCountdownReminderKeys]) {
    if (k.startsWith(prefix)) sentCountdownReminderKeys.delete(k);
  }
}

export function getSentCountdownReminderKeys(): Set<string> {
  return sentCountdownReminderKeys;
}

interface CountdownStore {
  items: Countdown[];
  loaded: boolean;
  loadCountdowns: () => Promise<void>;
  createCountdown: (input: NewCountdownInput) => Promise<Countdown | null>;
  updateCountdown: (id: number, patch: CountdownPatch) => Promise<Countdown | null>;
  togglePin: (id: number) => Promise<void>;
  deleteCountdown: (id: number) => Promise<Countdown | null>;
  restoreCountdown: (row: Countdown) => Promise<void>;
  reorderGroup: (groupPinned: boolean, newVisibleOrderIds: number[]) => Promise<void>;
  reassignCategory: (fromCategory: string, toCategory: string) => Promise<void>;
  restoreCategoryForIds: (ids: number[], toCategory: string) => Promise<void>;
  checkCountdownReminders: () => Promise<void>;
}

export const useCountdownStore = create<CountdownStore>((set, get) => ({
  items: [],
  loaded: false,

  async loadCountdowns() {
    try {
      const list = await countdownRepo.list();
      set({ items: sortCountdowns(list), loaded: true });
    } catch (e) {
      showToast(`读取倒数日失败：${(e as Error).message}`);
    }
  },

  async createCountdown(input) {
    try {
      const created = await countdownRepo.create(input);
      set((s) => ({ items: sortCountdowns([...s.items, created]), loaded: true }));
      return created;
    } catch (e) {
      showToast(`新建倒数日失败：${(e as Error).message}`);
      return null;
    }
  },

  async updateCountdown(id, patch) {
    try {
      const prev = get().items.find((x) => x.id === id);
      const updated = await countdownRepo.update(id, patch);
      if (
        prev &&
        (patch.clear_remind_last_key ||
          shouldResetCountdownRemindKey(prev, updated))
      ) {
        clearSentKeysForItem(id);
      }
      set((s) => ({
        items: sortCountdowns(s.items.map((x) => (x.id === id ? updated : x))),
      }));
      return updated;
    } catch (e) {
      showToast(`更新倒数日失败：${(e as Error).message}`);
      return null;
    }
  },

  async togglePin(id) {
    const cur = get().items.find((x) => x.id === id);
    if (!cur) return;
    const nextPinned = cur.pinned ? 0 : 1;
    // 切换置顶分组时，放到目标分组末尾，避免原 order_index 导致位置突然插入中部
    const targetMax = get()
      .items.filter((x) => (x.pinned ? 1 : 0) === nextPinned && x.order_index != null)
      .reduce((m, x) => Math.max(m, x.order_index as number), -1);
    await get().updateCountdown(id, { pinned: nextPinned, order_index: targetMax + 1 });
  },

  async deleteCountdown(id) {
    try {
      const removed = await countdownRepo.hardDelete(id);
      if (removed) {
        clearSentKeysForItem(id);
        set((s) => ({ items: s.items.filter((x) => x.id !== id) }));
      }
      return removed;
    } catch (e) {
      showToast(`删除倒数日失败：${(e as Error).message}`);
      return null;
    }
  },

  async restoreCountdown(row) {
    await countdownRepo.restore(row);
    clearSentKeysForItem(row.id);
    set((s) => ({
      items: sortCountdowns([...s.items.filter((x) => x.id !== row.id), row]),
    }));
  },

  async reorderGroup(groupPinned, newVisibleOrderIds) {
    const prev = get().items;
    const updates = computeGroupReorderUpdates(prev, groupPinned, newVisibleOrderIds);
    const byId = new Map(updates.map((u) => [u.id, u.order_index]));
    set({
      items: sortCountdowns(
        prev.map((x) => (byId.has(x.id) ? { ...x, order_index: byId.get(x.id)! } : x)),
      ),
    });
    try {
      await countdownRepo.reorder(updates);
    } catch (e) {
      set({ items: prev });
      showToast(`排序保存失败：${(e as Error).message}`);
    }
  },

  async reassignCategory(fromCategory, toCategory) {
    try {
      await countdownRepo.reassignCategory(fromCategory, toCategory);
      set((s) => ({
        items: s.items.map((x) =>
          x.category === fromCategory ? { ...x, category: toCategory } : x,
        ),
      }));
    } catch (e) {
      showToast(`迁移分类失败：${(e as Error).message}`);
    }
  },

  async restoreCategoryForIds(ids, toCategory) {
    if (ids.length === 0) return;
    try {
      const updated = await Promise.all(
        ids.map((id) => countdownRepo.update(id, { category: toCategory })),
      );
      const byId = new Map(updated.map((u) => [u.id, u]));
      set((s) => ({
        items: sortCountdowns(s.items.map((x) => byId.get(x.id) ?? x)),
      }));
    } catch (e) {
      showToast(`恢复标签关联失败：${(e as Error).message}`);
    }
  },

  async checkCountdownReminders() {
    const items = get().items;
    if (items.length === 0) return;
    const dueList = getDueCountdownReminders(items, new Date()).filter(
      (due) => !sentCountdownReminderKeys.has(countdownReminderKey(due.item.id, due.occurrenceKey)),
    );
    if (dueList.length === 0) return;

    const tags = loadCountdownTags();
    const cards = dueList.map((due) =>
      countdownReminderCardOf(due, resolveCountdownTag(due.item.category, tags)),
    );
    try {
      const delivered = await pushReminderCards(cards);
      if (delivered) {
        for (const card of cards) {
          sentCountdownReminderKeys.add(card.key);
        }
      }
    } catch {
      // 弹窗投递失败时不写锚点键、不锁会话集合，下次轮询会自动重试。
    }
  },
}));
