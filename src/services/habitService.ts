// 1.3.0：习惯（Habits）纯业务逻辑层——规则解析/序列化、惰性周期计算、连续达标、到期推进。
// 全部为无副作用纯函数，以本地日期 YYYY-MM-DD 为基准，每周从周一（1）算起。
import type { TimeSlot, Transaction } from "../types/transaction";

export type RepeatKind =
  | "daily"
  | "weekly_count"
  | "monthly_count"
  | "weekly_days"
  | "monthly_days";

export interface RepeatRule {
  kind: RepeatKind;
  count?: number; // weekly_count (1..7) / monthly_count (1..31)
  days?: number[]; // weekly_days (1..7, 1=周一..7=周日) / monthly_days (1..31)
  defaultSlot: TimeSlot; // 新建/编辑时设定的默认时段；Next 拖动只改当次，推进时恢复
}

export interface HabitLogItem {
  date: string; // YYYY-MM-DD
  kind: "done" | "skip";
}

export interface HabitProgress {
  target: number;
  done: number;
  displayMode: "dots" | "bar";
  dots: boolean[]; // target <= 7 时使用
  streak: number;
  unit: "天" | "周" | "月";
  recentLogs: HabitLogItem[];
}

const VALID_SLOTS: ReadonlySet<string> = new Set(["none", "morning", "noon", "evening"]);
const WEEKDAY_SHORT = ["", "一", "二", "三", "四", "五", "六", "日"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function fmtLocalDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseLocalDate(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0);
}

export function addDays(ymd: string, delta: number): string {
  const d = parseLocalDate(ymd);
  d.setDate(d.getDate() + delta);
  return fmtLocalDate(d);
}

// JS getDay() (0=周日..6=周六) 转 ISO 周几 (1=周一..7=周日)
export function isoWeekday(d: Date): number {
  const g = d.getDay();
  return g === 0 ? 7 : g;
}

// 获取 d 所在自然周的周一 YYYY-MM-DD（每周从周一起算）
export function mondayOf(d: Date): string {
  const offset = isoWeekday(d) - 1;
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset, 0, 0, 0, 0);
  return fmtLocalDate(m);
}

function monthStartOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
}

function monthEndOf(d: Date): string {
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  return fmtLocalDate(last);
}

function parseDaysList(raw: string, min: number, max: number): number[] {
  const set = new Set<number>();
  for (const part of raw.split(",")) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n >= min && n <= max) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

// 解析 repeat_rule 串；非法或空串返回 null
export function parseRepeatRule(raw: string | null | undefined): RepeatRule | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const [body, slotPart] = trimmed.split("@");
  const defaultSlot: TimeSlot =
    slotPart && VALID_SLOTS.has(slotPart) ? (slotPart as TimeSlot) : "none";

  if (body === "daily") {
    return { kind: "daily", defaultSlot };
  }

  const colonIdx = body.indexOf(":");
  if (colonIdx <= 0) return null;
  const kind = body.slice(0, colonIdx);
  const arg = body.slice(colonIdx + 1);

  if (kind === "weekly_count") {
    const n = Number(arg);
    if (!Number.isInteger(n) || n < 1 || n > 7) return null;
    return { kind: "weekly_count", count: n, defaultSlot };
  }
  if (kind === "monthly_count") {
    const n = Number(arg);
    if (!Number.isInteger(n) || n < 1 || n > 31) return null;
    return { kind: "monthly_count", count: n, defaultSlot };
  }
  if (kind === "weekly_days") {
    const days = parseDaysList(arg, 1, 7);
    if (days.length === 0) return null;
    return { kind: "weekly_days", days, defaultSlot };
  }
  if (kind === "monthly_days") {
    const days = parseDaysList(arg, 1, 31);
    if (days.length === 0) return null;
    return { kind: "monthly_days", days, defaultSlot };
  }
  return null;
}

export function formatRepeatRule(rule: RepeatRule): string {
  let body: string;
  switch (rule.kind) {
    case "daily":
      body = "daily";
      break;
    case "weekly_count":
      body = `weekly_count:${Math.max(1, Math.min(7, Math.round(rule.count ?? 1)))}`;
      break;
    case "monthly_count":
      body = `monthly_count:${Math.max(1, Math.min(31, Math.round(rule.count ?? 1)))}`;
      break;
    case "weekly_days": {
      const days = [...new Set(rule.days ?? [])]
        .filter((d) => d >= 1 && d <= 7)
        .sort((a, b) => a - b);
      body = `weekly_days:${(days.length ? days : [1]).join(",")}`;
      break;
    }
    case "monthly_days": {
      const days = [...new Set(rule.days ?? [])]
        .filter((d) => d >= 1 && d <= 31)
        .sort((a, b) => a - b);
      body = `monthly_days:${(days.length ? days : [1]).join(",")}`;
      break;
    }
  }
  return rule.defaultSlot && rule.defaultSlot !== "none" ? `${body}@${rule.defaultSlot}` : body;
}

export function formatRepeatLabel(rule: RepeatRule): string {
  switch (rule.kind) {
    case "daily":
      return "每天";
    case "weekly_count":
      return `每周 ${rule.count ?? 1} 次`;
    case "monthly_count":
      return `每月 ${rule.count ?? 1} 次`;
    case "weekly_days":
      return `每周${(rule.days ?? []).map((d) => WEEKDAY_SHORT[d]).join("、")}`;
    case "monthly_days":
      return `每月 ${(rule.days ?? []).join("、")} 号`;
  }
}

export function isHabitTx(t: Pick<Transaction, "repeat_rule">): boolean {
  return parseRepeatRule(t.repeat_rule) !== null;
}

export function isCountHabit(rule: RepeatRule): boolean {
  return rule.kind === "daily" || rule.kind === "weekly_count" || rule.kind === "monthly_count";
}

export function isCalendarHabit(rule: RepeatRule): boolean {
  return rule.kind === "weekly_days" || rule.kind === "monthly_days";
}

// 隐身判断：next_due_date 晚于今日时隐藏；日历型还需今日命中规则指定日，跨天未做自动隐身
export function isHabitDueToday(
  t: Pick<Transaction, "repeat_rule" | "next_due_date">,
  today: string = fmtLocalDate(new Date()),
): boolean {
  const rule = parseRepeatRule(t.repeat_rule);
  if (!rule) return true;
  if (t.next_due_date && t.next_due_date > today) return false;
  if (isCalendarHabit(rule)) {
    return isScheduledOn(rule, parseLocalDate(today));
  }
  return true;
}

export function parseSkips(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.filter((x): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)))].sort();
  } catch {
    return [];
  }
}

export function serializeSkips(dates: string[]): string | null {
  const unique = [...new Set(dates)].sort();
  return unique.length > 0 ? JSON.stringify(unique) : null;
}

// 收集某条习惯在历史记录中的全部本地完成日期（YYYY-MM-DD）
export function habitCompletionDates(habit: Transaction, history: Transaction[]): string[] {
  const dates: string[] = [];
  for (const r of history) {
    if (r.deleted || r.status !== "completed") continue;
    if (r.parent_id !== habit.id && r.id !== habit.id) continue;
    const raw = r.completed_time ?? r.updated_time ?? r.created_time;
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      dates.push(fmtLocalDate(d));
    }
  }
  return dates;
}

function isScheduledOn(rule: RepeatRule, d: Date): boolean {
  if (rule.kind === "daily") return true;
  if (rule.kind === "weekly_days") return (rule.days ?? []).includes(isoWeekday(d));
  if (rule.kind === "monthly_days") return (rule.days ?? []).includes(d.getDate());
  return false;
}

// 计算从 afterYmd 的下一天起，下一个匹配日历规则的日期
export function nextCalendarDateAfter(rule: RepeatRule, afterYmd: string): string {
  const base = parseLocalDate(afterYmd);
  for (let i = 1; i <= 400; i++) {
    const cand = new Date(base.getFullYear(), base.getMonth(), base.getDate() + i);
    if (isScheduledOn(rule, cand)) return fmtLocalDate(cand);
  }
  return addDays(afterYmd, 1);
}

// 日历型新建/转换时的首个到期日（今天命中就是今天，否则下一个指定日）
export function firstDueDateForRule(rule: RepeatRule, now: Date = new Date()): string {
  const today = fmtLocalDate(now);
  if (isCountHabit(rule)) return today;
  if (isScheduledOn(rule, now)) return today;
  return nextCalendarDateAfter(rule, today);
}

// 勾选完成一次后计算新的 next_due_date
export function computeNextDueAfterComplete(
  habit: Transaction,
  history: Transaction[],
  now: Date = new Date(),
): string {
  const rule = parseRepeatRule(habit.repeat_rule);
  const today = fmtLocalDate(now);
  if (!rule) return today;

  if (rule.kind === "daily") {
    return addDays(today, 1);
  }
  if (rule.kind === "weekly_count") {
    const start = mondayOf(now);
    const end = addDays(start, 6);
    const prevCount = habitCompletionDates(habit, history).filter(
      (d) => d >= start && d <= end,
    ).length;
    const target = rule.count ?? 1;
    // prevCount 不含本次刚勾的（或已含则调用方传入最新 history；这里按传入 history 已含本次来算，若为空至少为 1）
    const total = Math.max(1, prevCount);
    if (total >= target) return addDays(start, 7);
    return addDays(today, 1);
  }
  if (rule.kind === "monthly_count") {
    const start = monthStartOf(now);
    const end = monthEndOf(now);
    const prevCount = habitCompletionDates(habit, history).filter(
      (d) => d >= start && d <= end,
    ).length;
    const target = rule.count ?? 1;
    const total = Math.max(1, prevCount);
    if (total >= target) {
      const nextFirst = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return fmtLocalDate(nextFirst);
    }
    return addDays(today, 1);
  }
  return nextCalendarDateAfter(rule, today);
}

// 跳过今日后计算新的 next_due_date：次数型（含每日）推到明天，日历型推到下一个指定日
export function computeNextDueAfterSkip(rule: RepeatRule, now: Date = new Date()): string {
  const today = fmtLocalDate(now);
  if (isCountHabit(rule)) return addDays(today, 1);
  return nextCalendarDateAfter(rule, today);
}

function periodUnitOf(rule: RepeatRule): "天" | "周" | "月" {
  if (rule.kind === "daily") return "天";
  if (rule.kind === "weekly_count" || rule.kind === "weekly_days") return "周";
  return "月";
}

// 惰性计算本周期进度、连续达标数与近期日志
export function computeHabitProgress(
  habit: Transaction,
  history: Transaction[],
  now: Date = new Date(),
): HabitProgress {
  const rule = parseRepeatRule(habit.repeat_rule) ?? { kind: "daily", defaultSlot: "none" };
  const today = fmtLocalDate(now);
  const doneList = habitCompletionDates(habit, history);
  const doneSet = new Set(doneList);
  const skipList = parseSkips(habit.repeat_skips);
  const skipSet = new Set(skipList);
  const unit = periodUnitOf(rule);

  const createdDate = (() => {
    const d = new Date(habit.created_time);
    return Number.isNaN(d.getTime()) ? today : fmtLocalDate(d);
  })();
  const earliestDate = [createdDate, ...doneList, ...skipList].sort()[0] ?? today;

  // 1. 本周期进度与目标点/细条
  let target = 1;
  let done = 0;
  let dots: boolean[] = [];

  if (rule.kind === "daily") {
    const mon = mondayOf(now);
    target = 7;
    dots = Array.from({ length: 7 }, (_, i) => doneSet.has(addDays(mon, i)));
    done = dots.filter(Boolean).length;
  } else if (rule.kind === "weekly_count") {
    const mon = mondayOf(now);
    const sun = addDays(mon, 6);
    target = rule.count ?? 1;
    done = doneList.filter((d) => d >= mon && d <= sun).length;
    dots = Array.from({ length: target }, (_, i) => i < done);
  } else if (rule.kind === "monthly_count") {
    const ms = monthStartOf(now);
    const me = monthEndOf(now);
    target = rule.count ?? 1;
    done = doneList.filter((d) => d >= ms && d <= me).length;
    dots = target <= 7 ? Array.from({ length: target }, (_, i) => i < done) : [];
  } else if (rule.kind === "weekly_days") {
    const mon = mondayOf(now);
    const days = rule.days ?? [1];
    target = days.length;
    dots = days.map((wd) => {
      const ymd = addDays(mon, wd - 1);
      return doneSet.has(ymd);
    });
    done = dots.filter(Boolean).length;
  } else {
    const days = rule.days ?? [1];
    const year = now.getFullYear();
    const month = now.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const validDays = days.filter((d) => d <= lastDay);
    target = validDays.length || 1;
    const ym = `${year}-${pad2(month + 1)}`;
    dots =
      target <= 7
        ? validDays.map((day) => {
            const ymd = `${ym}-${pad2(day)}`;
            return doneSet.has(ymd);
          })
        : [];
    done = validDays.filter((day) => {
      const ymd = `${ym}-${pad2(day)}`;
      return doneSet.has(ymd);
    }).length;
  }

  // 2. 连续达标计算（惰性按本地日期回溯）
  let streak = 0;

  if (rule.kind === "daily") {
    let cursor = doneSet.has(today) || skipSet.has(today) ? today : addDays(today, -1);
    while (cursor >= earliestDate) {
      if (doneSet.has(cursor)) {
        streak++;
        cursor = addDays(cursor, -1);
      } else if (skipSet.has(cursor)) {
        cursor = addDays(cursor, -1);
      } else {
        break;
      }
    }
  } else if (rule.kind === "weekly_count") {
    const curMon = mondayOf(now);
    const curSun = addDays(curMon, 6);
    const req = rule.count ?? 1;
    const curDone = doneList.filter((d) => d >= curMon && d <= curSun).length;
    if (curDone >= req) streak++;
    let mon = addDays(curMon, -7);
    const minMon = mondayOf(parseLocalDate(earliestDate));
    while (mon >= minMon) {
      const sun = addDays(mon, 6);
      const cnt = doneList.filter((d) => d >= mon && d <= sun).length;
      if (cnt < req) break;
      streak++;
      mon = addDays(mon, -7);
    }
  } else if (rule.kind === "monthly_count") {
    const req = rule.count ?? 1;
    const curMs = monthStartOf(now);
    const curMe = monthEndOf(now);
    if (doneList.filter((d) => d >= curMs && d <= curMe).length >= req) streak++;
    let y = now.getFullYear();
    let m = now.getMonth() - 1;
    const minMs = monthStartOf(parseLocalDate(earliestDate));
    for (let guard = 0; guard < 120; guard++) {
      if (m < 0) {
        m = 11;
        y--;
      }
      const d = new Date(y, m, 1);
      const ms = monthStartOf(d);
      if (ms < minMs) break;
      const me = monthEndOf(d);
      if (doneList.filter((x) => x >= ms && x <= me).length < req) break;
      streak++;
      m--;
    }
  } else if (rule.kind === "weekly_days") {
    const days = rule.days ?? [1];
    const curMon = mondayOf(now);
    const checkWeek = (mon: string, upTo: string): "met" | "skip_only" | "broken" => {
      let hasDone = false;
      for (const wd of days) {
        const ymd = addDays(mon, wd - 1);
        if (ymd > upTo) continue;
        if (doneSet.has(ymd)) {
          hasDone = true;
        } else if (!skipSet.has(ymd)) {
          return "broken";
        }
      }
      return hasDone ? "met" : "skip_only";
    };
    const curRes = checkWeek(curMon, today);
    const allWeekScheduledPassed = days.every((wd) => addDays(curMon, wd - 1) <= today);
    if (curRes === "met" && allWeekScheduledPassed) streak++;
    if (curRes !== "broken") {
      let mon = addDays(curMon, -7);
      const minMon = mondayOf(parseLocalDate(earliestDate));
      while (mon >= minMon) {
        const res = checkWeek(mon, addDays(mon, 6));
        if (res === "broken") break;
        if (res === "met") streak++;
        mon = addDays(mon, -7);
      }
    }
  } else if (rule.kind === "monthly_days") {
    const days = rule.days ?? [1];
    const checkMonth = (year: number, month: number, upTo: string): "met" | "skip_only" | "broken" => {
      const lastDay = new Date(year, month + 1, 0).getDate();
      const ym = `${year}-${pad2(month + 1)}`;
      let hasDone = false;
      for (const day of days) {
        if (day > lastDay) continue;
        const ymd = `${ym}-${pad2(day)}`;
        if (ymd > upTo) continue;
        if (doneSet.has(ymd)) hasDone = true;
        else if (!skipSet.has(ymd)) return "broken";
      }
      return hasDone ? "met" : "skip_only";
    };
    const curY = now.getFullYear();
    const curM = now.getMonth();
    const curRes = checkMonth(curY, curM, today);
    const lastDayCur = new Date(curY, curM + 1, 0).getDate();
    const allCurPassed = days.filter((d) => d <= lastDayCur).every((d) => `${curY}-${pad2(curM + 1)}-${pad2(d)}` <= today);
    if (curRes === "met" && allCurPassed) streak++;
    if (curRes !== "broken") {
      let y = curY;
      let m = curM - 1;
      const minMs = monthStartOf(parseLocalDate(earliestDate));
      for (let guard = 0; guard < 120; guard++) {
        if (m < 0) {
          m = 11;
          y--;
        }
        const d = new Date(y, m, 1);
        if (monthStartOf(d) < minMs) break;
        const res = checkMonth(y, m, monthEndOf(d));
        if (res === "broken") break;
        if (res === "met") streak++;
        m--;
      }
    }
  }

  // 3. 近期完成 / 跳过记录（倒序最多 12 条）
  const recentLogs: HabitLogItem[] = [
    ...doneList.map((date) => ({ date, kind: "done" as const })),
    ...skipList.map((date) => ({ date, kind: "skip" as const })),
  ]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 12);

  return {
    target,
    done,
    displayMode: target <= 7 ? "dots" : "bar",
    dots,
    streak,
    unit,
    recentLogs,
  };
}
