// 1.8.0：倒数日仓储抽象（与 TransactionRepository 平行，完全隔离）。
import type { Countdown, CountdownMode, CountdownRepeat } from "../types/countdown";

export interface NewCountdownInput {
  sync_id?: string | null;
  title: string;
  note?: string | null;
  target_date: string; // YYYY-MM-DD
  mode?: CountdownMode;
  repeat_type?: CountdownRepeat;
  category?: string;
  pinned?: number;
  order_index?: number | null;
  remind_days_before?: number | null;
  remind_time?: string | null;
}

export type CountdownPatch = Partial<
  Pick<
    Countdown,
    | "title"
    | "note"
    | "target_date"
    | "mode"
    | "repeat_type"
    | "category"
    | "pinned"
    | "order_index"
    | "remind_days_before"
    | "remind_time"
    | "remind_last_key"
  >
> & {
  clear_note?: boolean;
  clear_order_index?: boolean;
  clear_remind_days_before?: boolean;
  clear_remind_time?: boolean;
  clear_remind_last_key?: boolean;
};

export interface CountdownOrderUpdate {
  id: number;
  order_index: number;
}

export interface CountdownRepository {
  list(): Promise<Countdown[]>;
  create(input: NewCountdownInput): Promise<Countdown>;
  update(id: number, patch: CountdownPatch): Promise<Countdown>;
  /** 物理删除单条记录，返回删除前快照供 5 秒撤销恢复。 */
  hardDelete(id: number): Promise<Countdown | null>;
  /** 按原 id 与原始时间戳原子插回快照。 */
  restore(row: Countdown): Promise<void>;
  /** 批量写入同组手动拖拽顺序。 */
  reorder(updates: CountdownOrderUpdate[]): Promise<void>;
  /** 删除标签时将该标签下的倒数日批量迁移到兜底标签（如 other）。 */
  reassignCategory(fromCategory: string, toCategory: string): Promise<number>;
}
