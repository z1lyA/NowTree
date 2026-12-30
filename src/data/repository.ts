import type { Transaction, Status, Category, DeadlineType } from "../types/transaction";

export interface TransactionQuery {
  status?: Status;
  category?: Category | null;
  parentId?: number | null;
}

export interface NewTransactionInput {
  title: string;
  note?: string | null;
  category?: Category | null;
  status?: Status;
  deadline_type?: DeadlineType;
  deadline_date?: string | null;
  priority?: number | null;
  reminder_time?: string | null;
  parent_id?: number | null;
  time_slot?: "none" | "morning" | "noon" | "evening";
  sync_id?: string | null; // 0.1.19：Rust 端生成；前端 fallback（内存库）可带
  completed_time?: string | null;
  archived_at?: string | null;
  repeat_rule?: string | null;
  next_due_date?: string | null;
  repeat_skips?: string | null;
  next_order_index?: number | null;
}

export interface ConvertInput {
  title: string;
  note?: string | null;
  category: Category;
  deadline_type?: DeadlineType;
  deadline_date?: string | null;
  priority?: number | null;
  reminder_time?: string | null;
}

export type TransactionPatch = Partial<Transaction> & {
  clear_parent?: boolean;
  clear_reminder?: boolean;
  clear_note?: boolean;
  clear_completed?: boolean;
  clear_archived?: boolean;
  clear_deadline_date?: boolean;
  clear_repeat_rule?: boolean;
  clear_next_due_date?: boolean;
  clear_repeat_skips?: boolean;
};

// ★ 数据访问层抽象（扩展 seam）。当前实现见 tauriRepo.ts
export interface TransactionRepository {
  list(query?: TransactionQuery): Promise<Transaction[]>;
  get(id: number): Promise<Transaction | null>;
  create(input: NewTransactionInput): Promise<Transaction>;
  // clear_*=true 时显式把对应列置 NULL（JSON 下 Option<Option<T>> 无法表达 Some(None)）。
  update(id: number, patch: TransactionPatch): Promise<Transaction>;
  // 1.1.11：物理删除整棵子树，返回删除前的完整快照（父在前子在后）供 5 秒撤销条重插。
  hardDelete(id: number): Promise<Transaction[]>;
  // 1.1.11：按原 id 原子插回被物理删除的快照列表。
  restoreSnapshots(rows: Transaction[]): Promise<void>;
  convertFromInbox(id: number, input: ConvertInput): Promise<Transaction>;
  // 1.1.11：归档 / 撤销归档 / 历史只读查询 / 导出年表 Markdown
  archiveMany(ids: number[], archivedAt: string): Promise<void>;
  unarchiveMany(ids: number[]): Promise<void>;
  listHistory(): Promise<Transaction[]>;
  exportMarkdown(defaultName: string, content: string): Promise<"ok" | "cancelled">;
}
