// 1.8.0：内存版倒数日仓储（浏览器预览 / vitest 契约测试共用）。
import {
  isValidRemindDaysBefore,
  isValidRemindTime,
  isValidYmd,
  shouldResetCountdownRemindKey,
  sortCountdowns,
} from "../services/countdownService";
import { DEFAULT_COUNTDOWN_REMIND_TIME } from "../types/countdown";
import type { Countdown, CountdownMode, CountdownRepeat } from "../types/countdown";
import type {
  CountdownOrderUpdate,
  CountdownPatch,
  CountdownRepository,
  NewCountdownInput,
} from "./countdownRepository";

const VALID_MODES = new Set<CountdownMode>(["countdown", "countup"]);
const VALID_REPEATS = new Set<CountdownRepeat>(["none", "monthly", "yearly"]);

function normalizeRemindConfig(
  days: number | null | undefined,
  time: string | null | undefined,
): { remind_days_before: number | null; remind_time: string | null } {
  if (days == null) return { remind_days_before: null, remind_time: null };
  if (!isValidRemindDaysBefore(days)) {
    throw new Error(`非法提前提醒天数：${days}（仅支持 0/1/3/7）`);
  }
  const trimmed = time?.trim();
  if (!trimmed) return { remind_days_before: days, remind_time: DEFAULT_COUNTDOWN_REMIND_TIME };
  if (!isValidRemindTime(trimmed)) {
    throw new Error(`提醒时刻格式不正确：'${trimmed}'（需为 HH:mm）`);
  }
  return { remind_days_before: days, remind_time: trimmed };
}

function normalizeCategory(raw?: string): string {
  const trimmed = (raw ?? "other").trim();
  return trimmed || "other";
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `cd-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

/** 备份导入（纯逻辑契约）：旧备份不含 countdowns 字段（undefined）时不报错且不误删现有记录。 */
export function mergeBackupCountdowns(
  existing: Countdown[],
  incoming: Countdown[] | undefined,
): Countdown[] {
  if (incoming === undefined) return existing.map((c) => ({ ...c }));
  const map = new Map(existing.map((c) => [c.id, { ...c }]));
  for (const row of incoming) {
    if (!row.title.trim()) throw new Error(`倒数日 (id=${row.id}) 标题不能为空`);
    if (!isValidYmd(row.target_date)) throw new Error(`倒数日 (id=${row.id}) 日期非法：${row.target_date}`);
    if (!VALID_MODES.has(row.mode)) throw new Error(`倒数日 (id=${row.id}) 模式非法：${row.mode}`);
    if (!VALID_REPEATS.has(row.repeat_type)) {
      throw new Error(`倒数日 (id=${row.id}) 重复类型非法：${row.repeat_type}`);
    }
    map.set(row.id, {
      ...row,
      category: normalizeCategory(row.category),
      pinned: row.pinned ? 1 : 0,
      sync_id: row.sync_id?.trim() ? row.sync_id : makeUuid(),
    });
  }
  return sortCountdowns([...map.values()]);
}

export class MemoryCountdownRepository implements CountdownRepository {
  private rows: Countdown[] = [];
  private nextId = 1;

  async list(): Promise<Countdown[]> {
    return sortCountdowns(this.rows).map((c) => ({ ...c }));
  }

  async create(input: NewCountdownInput): Promise<Countdown> {
    const title = input.title.trim();
    if (!title) throw new Error("倒数日标题不能为空");
    if (!isValidYmd(input.target_date)) {
      throw new Error(`目标日期格式不正确：'${input.target_date}'`);
    }
    const mode: CountdownMode = input.mode ?? "countdown";
    if (!VALID_MODES.has(mode)) throw new Error(`非法计日模式：'${mode}'`);
    const repeat_type: CountdownRepeat = input.repeat_type ?? "none";
    if (!VALID_REPEATS.has(repeat_type)) throw new Error(`非法重复类型：'${repeat_type}'`);

    const pinned = input.pinned ? 1 : 0;
    const sameGroupMax = this.rows
      .filter((r) => (r.pinned ? 1 : 0) === pinned && r.order_index != null)
      .reduce((max, r) => Math.max(max, r.order_index as number), -1);
    const { remind_days_before, remind_time } = normalizeRemindConfig(
      input.remind_days_before,
      input.remind_time,
    );
    const now = new Date().toISOString();
    const row: Countdown = {
      id: this.nextId++,
      sync_id: input.sync_id?.trim() ? input.sync_id : makeUuid(),
      title,
      note: input.note?.trim() ? input.note.trim() : null,
      target_date: input.target_date,
      mode,
      repeat_type,
      category: normalizeCategory(input.category),
      pinned,
      order_index: input.order_index ?? sameGroupMax + 1,
      remind_days_before,
      remind_time,
      remind_last_key: null,
      created_time: now,
      updated_time: now,
    };
    this.rows.push(row);
    return { ...row };
  }

  async update(id: number, patch: CountdownPatch): Promise<Countdown> {
    const idx = this.rows.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error(`找不到倒数日 id=${id}`);
    const cur = this.rows[idx];
    const title = patch.title !== undefined ? patch.title.trim() : cur.title;
    if (!title) throw new Error("倒数日标题不能为空");
    const target_date = patch.target_date !== undefined ? patch.target_date : cur.target_date;
    if (!isValidYmd(target_date)) throw new Error(`目标日期格式不正确：'${target_date}'`);
    const mode = patch.mode ?? cur.mode;
    if (!VALID_MODES.has(mode)) throw new Error(`非法计日模式：'${mode}'`);
    const repeat_type = patch.repeat_type ?? cur.repeat_type;
    if (!VALID_REPEATS.has(repeat_type)) throw new Error(`非法重复类型：'${repeat_type}'`);

    const rawRemindDays = patch.clear_remind_days_before
      ? null
      : patch.remind_days_before !== undefined
        ? patch.remind_days_before
        : cur.remind_days_before;
    const rawRemindTime = patch.clear_remind_time
      ? null
      : patch.remind_time !== undefined
        ? patch.remind_time
        : cur.remind_time;
    const { remind_days_before, remind_time } = normalizeRemindConfig(rawRemindDays, rawRemindTime);

    const resetAnchor = shouldResetCountdownRemindKey(cur, {
      target_date,
      mode,
      repeat_type,
      remind_days_before,
      remind_time,
    });
    let remind_last_key: string | null;
    if (patch.clear_remind_last_key) {
      remind_last_key = null;
    } else if (patch.remind_last_key !== undefined) {
      if (patch.remind_last_key !== null && !isValidYmd(patch.remind_last_key)) {
        throw new Error(`提醒周期锚点格式不正确：'${patch.remind_last_key}'`);
      }
      remind_last_key = patch.remind_last_key;
    } else if (resetAnchor) {
      remind_last_key = null;
    } else {
      remind_last_key = cur.remind_last_key;
    }

    const next: Countdown = {
      ...cur,
      title,
      note: patch.clear_note
        ? null
        : patch.note !== undefined
          ? patch.note?.trim() || null
          : cur.note,
      target_date,
      mode,
      repeat_type,
      category: patch.category !== undefined ? normalizeCategory(patch.category) : cur.category,
      pinned: patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : cur.pinned,
      order_index: patch.clear_order_index
        ? null
        : patch.order_index !== undefined
          ? patch.order_index
          : cur.order_index,
      remind_days_before,
      remind_time,
      remind_last_key,
      updated_time: new Date().toISOString(),
    };
    this.rows[idx] = next;
    return { ...next };
  }

  async hardDelete(id: number): Promise<Countdown | null> {
    const idx = this.rows.findIndex((r) => r.id === id);
    if (idx === -1) return null;
    const [removed] = this.rows.splice(idx, 1);
    return { ...removed };
  }

  async restore(row: Countdown): Promise<void> {
    if (!isValidYmd(row.target_date)) {
      throw new Error(`目标日期格式不正确：'${row.target_date}'`);
    }
    const existingIdx = this.rows.findIndex((r) => r.id === row.id);
    if (existingIdx >= 0) this.rows[existingIdx] = { ...row };
    else this.rows.push({ ...row });
    if (row.id >= this.nextId) this.nextId = row.id + 1;
  }

  async reorder(updates: CountdownOrderUpdate[]): Promise<void> {
    if (updates.length === 0) return;
    const byId = new Map(updates.map((u) => [u.id, u.order_index]));
    const now = new Date().toISOString();
    this.rows = this.rows.map((r) =>
      byId.has(r.id) ? { ...r, order_index: byId.get(r.id)!, updated_time: now } : r,
    );
  }

  async reassignCategory(fromCategory: string, toCategory: string): Promise<number> {
    const fromC = fromCategory.trim();
    const toC = normalizeCategory(toCategory);
    if (!fromC || fromC === toC) return 0;
    const now = new Date().toISOString();
    let changed = 0;
    this.rows = this.rows.map((r) => {
      if (r.category !== fromC) return r;
      changed++;
      return { ...r, category: toC, updated_time: now };
    });
    return changed;
  }

  /** 仅供测试验证旧版无 countdowns 字段备份兼容与新版导入。 */
  importBackup(incoming?: Countdown[]): void {
    this.rows = mergeBackupCountdowns(this.rows, incoming);
    const maxId = this.rows.reduce((m, r) => Math.max(m, r.id), 0);
    if (maxId >= this.nextId) this.nextId = maxId + 1;
  }
}
