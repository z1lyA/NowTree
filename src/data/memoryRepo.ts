// 浏览器内 fallback 实现：不依赖 Rust/Tauri，用内存数组存储。
// 用途：
//   1) 在装好 Rust 之前，就能用 `npm run dev` 在浏览器里预览/联调 UI；
//   2) 自动化测试、Storybook 等无 Tauri 环境可复用同一 Repository 接口。
// 它严格实现 TransactionRepository 接口，与未来的 RestApiRepository 行为一致。
import type { Transaction, DeadlineType } from "../types/transaction";
import type {
  TransactionRepository,
  TransactionQuery,
  NewTransactionInput,
  ConvertInput,
  TransactionPatch,
} from "./repository";

let counter = 1;
const nowISO = () => new Date().toISOString();

// 0.1.19：生成稳定唯一 ID（UUID v4，浏览器/Node 有原生 crypto.randomUUID；
// 老环境回退到「时间+随机」串，保证始终非空、跨会话不撞。
function genSyncId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

function makeTransaction(input: Partial<Transaction> & { title: string }): Transaction {
  return {
    id: input.id ?? counter++,
    title: input.title,
    note: input.note ?? null,
    category: input.category ?? null,
    status: input.status ?? "inbox",
    deadline_type: (input.deadline_type ?? "none") as DeadlineType,
    deadline_date: input.deadline_date ?? null,
    priority: input.priority ?? null,
    created_time: input.created_time ?? nowISO(),
    completed_time: input.completed_time ?? null,
    updated_time: input.updated_time ?? nowISO(),
    parent_id: input.parent_id ?? null,
    show_in_next: input.show_in_next ?? false,
    deleted: input.deleted ?? false,
    order_index: input.order_index ?? null,
    reminder_time: input.reminder_time ?? null,
    reminder_done: input.reminder_done ?? 0,
    time_slot: input.time_slot ?? "none",
    sync_id: input.sync_id ?? genSyncId(),
    deleted_at: input.deleted_at ?? null,
    wait_auto_next: input.wait_auto_next ?? false,
    archived_at: input.archived_at ?? null,
    repeat_rule: input.repeat_rule ?? null,
    next_due_date: input.next_due_date ?? null,
    repeat_skips: input.repeat_skips ?? null,
    next_order_index: input.next_order_index ?? null,
    converted_at: input.converted_at ?? null,
  };
}

export class MemoryTransactionRepository implements TransactionRepository {
  private items: Transaction[] = [];

  async list(query: TransactionQuery = {}): Promise<Transaction[]> {
    let result = [...this.items];

    if (query.status) {
      result = result.filter((t) => t.status === query.status);
    }
    if (query.category !== undefined) {
      result = result.filter((t) => t.category === query.category);
    }
    if (query.parentId !== undefined) {
      result = result.filter((t) =>
        query.parentId === null ? t.parent_id === null : t.parent_id === query.parentId,
      );
    }
    // 1.1.11：工作视图只展示未删且未归档的项
    result = result.filter((t) => !t.deleted && !t.archived_at);
    result.sort((a, b) => (a.created_time < b.created_time ? 1 : -1));
    return result;
  }

  async get(id: number): Promise<Transaction | null> {
    return this.items.find((t) => t.id === id) ?? null;
  }

  async create(input: NewTransactionInput): Promise<Transaction> {
    const t = makeTransaction({
      title: input.title,
      note: input.note ?? null,
      category: input.category ?? null,
      status: input.status ?? "inbox",
      deadline_type: input.deadline_type ?? "none",
      deadline_date: input.deadline_date ?? null,
      priority: input.priority ?? null,
      reminder_time: input.reminder_time ?? null,
      parent_id: input.parent_id ?? null,
      time_slot: input.time_slot ?? "none",
      completed_time: input.completed_time ?? null,
      archived_at: input.archived_at ?? null,
      repeat_rule: input.repeat_rule ?? null,
      next_due_date: input.next_due_date ?? null,
      repeat_skips: input.repeat_skips ?? null,
      next_order_index: input.next_order_index ?? null,
    });
    this.items.push(t);
    return t;
  }

  async update(id: number, patch: TransactionPatch): Promise<Transaction> {
    const t = this.items.find((x) => x.id === id);
    if (!t) throw new Error(`Transaction ${id} not found`);
    // 把「清空标志」从 patch 中剥离并显式落实，避免它们作为杂散字段落到事务对象上。
    const {
      clear_parent,
      clear_reminder,
      clear_note,
      clear_completed,
      clear_archived,
      clear_deadline_date,
      clear_repeat_rule,
      clear_next_due_date,
      clear_repeat_skips,
      ...rest
    } = patch;
    // A3 修复：返回全新对象（展开 t 再叠加变更），而非原地 Object.assign 返回同一引用。
    const next: Transaction = { ...t, ...rest, updated_time: nowISO() };
    if (clear_note) next.note = null;
    if (clear_reminder) next.reminder_time = null;
    if (clear_parent) next.parent_id = null;
    if (clear_completed) next.completed_time = null;
    if (clear_archived) next.archived_at = null;
    if (clear_deadline_date) next.deadline_date = null;
    if (clear_repeat_rule) next.repeat_rule = null;
    if (clear_next_due_date) next.next_due_date = null;
    if (clear_repeat_skips) next.repeat_skips = null;
    const idx = this.items.findIndex((x) => x.id === id);
    this.items[idx] = next;
    return next;
  }

  // BFS 收集「根 + 全部后代」，天然保持父在前、子在后（供撤销按序重插）。
  private collectSubtreeBfs(rootId: number): Transaction[] {
    const root = this.items.find((t) => t.id === rootId);
    if (!root) return [];
    const out: Transaction[] = [root];
    const seen = new Set<number>([rootId]);
    for (let i = 0; i < out.length; i++) {
      const cur = out[i];
      for (const t of this.items) {
        if (t.parent_id === cur.id && !seen.has(t.id)) {
          seen.add(t.id);
          out.push(t);
        }
      }
    }
    return out;
  }

  async hardDelete(id: number): Promise<Transaction[]> {
    const root = this.items.find((t) => t.id === id);
    // 1.3.1：删除习惯本体时保留其历史打卡记录（解除 completed 子记录的 parent_id 关联）
    if (root?.repeat_rule) {
      this.items = this.items.map((t) =>
        t.parent_id === id && t.status === "completed" ? { ...t, parent_id: null } : t,
      );
    }
    const snapshots = this.collectSubtreeBfs(id).map((t) => ({ ...t }));
    const ids = new Set(snapshots.map((t) => t.id));
    this.items = this.items.filter((t) => !ids.has(t.id));
    return snapshots;
  }

  async restoreSnapshots(rows: Transaction[]): Promise<void> {
    for (const row of rows) {
      const copy = { ...row };
      const idx = this.items.findIndex((t) => t.id === copy.id);
      if (idx >= 0) {
        this.items[idx] = copy;
      } else {
        this.items.push(copy);
      }
      if (copy.id >= counter) counter = copy.id + 1;
    }
  }

  async convertFromInbox(id: number, input: ConvertInput): Promise<Transaction> {
    const t = this.items.find((x) => x.id === id);
    if (!t) throw new Error(`Transaction ${id} not found`);
    if (t.status !== "inbox") throw new Error(`Transaction ${id} is not in inbox`);
    const now = nowISO();
    const next: Transaction = {
      ...t,
      title: input.title,
      note: input.note ?? null,
      category: input.category,
      status: "active",
      converted_at: now,
      deadline_type: input.deadline_type ?? "none",
      deadline_date: input.deadline_date ?? null,
      priority: input.priority ?? null,
      updated_time: now,
    };
    const idx = this.items.findIndex((x) => x.id === id);
    this.items[idx] = next;
    return next;
  }

  async archiveMany(ids: number[], archivedAt: string): Promise<void> {
    const set = new Set(ids);
    const now = nowISO();
    this.items = this.items.map((t) =>
      set.has(t.id) ? { ...t, archived_at: archivedAt, updated_time: now } : t,
    );
  }

  async unarchiveMany(ids: number[]): Promise<void> {
    const set = new Set(ids);
    const now = nowISO();
    this.items = this.items.map((t) =>
      set.has(t.id) ? { ...t, archived_at: null, updated_time: now } : t,
    );
  }

  async listHistory(): Promise<Transaction[]> {
    return this.items
      .filter((t) => !t.deleted && t.status === "completed")
      .map((t) => ({ ...t }))
      .sort((a, b) => {
        const ta = a.completed_time ?? a.updated_time ?? a.created_time;
        const tb = b.completed_time ?? b.updated_time ?? b.created_time;
        if (ta !== tb) return ta < tb ? 1 : -1;
        return b.id - a.id;
      });
  }

  async exportMarkdown(defaultName: string, content: string): Promise<"ok" | "cancelled"> {
    // 浏览器预览环境降级为 Blob 下载；Node 测试环境静默返回 ok
    if (typeof document !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
      const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = defaultName;
      a.click();
      URL.revokeObjectURL(url);
    }
    return "ok";
  }
}
