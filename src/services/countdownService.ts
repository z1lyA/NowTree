// 1.8.0：倒数日纯公历日期计算与排序服务（无副作用、显式传入 todayYmd 便于确定性测试）。
// 所有日期差均走 UTC 零点整日计算，彻底规避本地夏令时与时区偏移误差。
import type {
  Countdown,
  CountdownMode,
  CountdownRemindDays,
  CountdownRepeat,
} from "../types/countdown";

const MS_PER_DAY = 86_400_000;
const VALID_REMIND_DAYS = new Set<number>([0, 1, 3, 7]);
const REMIND_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export type CountdownUnitMode = "ymd" | "months" | "weeks" | "days";

export interface UnitPart {
  value: string;
  unit: string;
}

export interface ParsedYmd {
  y: number;
  m: number; // 1..12
  d: number; // 1..31
}

export interface CalendarSpan {
  years: number;
  months: number;
  weeks: number;
  days: number;
  /** 扣掉完整公历年月后的剩余天数（供「月·天」模式精确展示，如 277 月 14 天） */
  remDaysAfterMonths: number;
}

export interface CountdownDisplay {
  kind: "remaining" | "today" | "overdue" | "elapsed" | "future";
  days: number; // 非负天数（today 为 0）
  span: CalendarSpan; // 自适应 年/月/周/天 拆分（始终非负）
  prefix: string;
  numberText: string | null; // today 为 null，UI 显示「就是今天」
  unit: string;
  headline: string; // 完整中文摘要，如「还有 18 天」「就是今天」「已过期 6 天」「已过 8445 天」
  occurrenceDate: string; // 倒数模式下的下一次发生日 / 一次性原目标日；正数模式下为原目标日
  nextRepeatDate: string | null; // 正数且重复时的下次周年/月度日期
  nextRepeatDays: number | null; // 距下次重复日天数（0 表示今天恰逢周年/月度）
  nextOccurrenceCount: number | null; // 重复纪念日下一次是第几周年/几岁/第几月
  cycleProgress: number | null; // 重复周期内已走过比例 0..1；一次性为 null
  dateLabel: string; // 卡片右下角简短日期文案
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatYmd(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

export function toLocalYmd(date: Date): string {
  return formatYmd(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function parseYmd(s: string): ParsedYmd | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

export function isValidYmd(s: string): boolean {
  return parseYmd(s) !== null;
}

/** 计算 toYmd - fromYmd 的整日差；任意参数非法时返回 0。 */
export function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const a = parseYmd(fromYmd);
  const b = parseYmd(toYmd);
  if (!a || !b) return 0;
  const utcA = Date.UTC(a.y, a.m - 1, a.d);
  const utcB = Date.UTC(b.y, b.m - 1, b.d);
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

/** 按指定年月夹紧公历日号（如 2/29 → 平年 2/28，31 → 小月 30 或 2 月 28/29）。 */
export function clampedYmd(year: number, month1: number, day: number): string {
  const maxDay = daysInMonth(year, month1);
  return formatYmd(year, month1, Math.min(Math.max(1, day), maxDay));
}

/** 根据设定日期与今天对比自动判定计日模式：过去日期 → 正数纪念，今天/未来 → 倒数。 */
export function inferCountdownMode(targetDate: string, todayYmd: string): CountdownMode {
  return diffCalendarDays(todayYmd, targetDate) < 0 ? "countup" : "countdown";
}

/** 按公历逐步推进年 → 月 → 周 → 天拆分（始终返回非负分量；起止倒序会自动对调）。 */
export function breakdownCalendarSpan(fromYmd: string, toYmd: string): CalendarSpan {
  const pA = parseYmd(fromYmd);
  const pB = parseYmd(toYmd);
  if (!pA || !pB) return { years: 0, months: 0, weeks: 0, days: 0, remDaysAfterMonths: 0 };

  const reversed = diffCalendarDays(fromYmd, toYmd) < 0;
  const start = reversed ? pB : pA;
  const endYmd = reversed ? fromYmd : toYmd;

  let years = Math.max(0, (reversed ? pA.y : pB.y) - start.y);
  if (years > 0 && diffCalendarDays(clampedYmd(start.y + years, start.m, start.d), endYmd) < 0) {
    years--;
  }

  let months = 0;
  let anchorYmd = clampedYmd(start.y + years, start.m, start.d);
  for (let mOff = 1; mOff <= 11; mOff++) {
    const totalMonths = start.m - 1 + mOff;
    const cy = start.y + years + Math.floor(totalMonths / 12);
    const cm = (totalMonths % 12) + 1;
    const candidate = clampedYmd(cy, cm, start.d);
    if (diffCalendarDays(candidate, endYmd) >= 0) {
      months = mOff;
      anchorYmd = candidate;
    } else {
      break;
    }
  }

  const remDays = Math.max(0, diffCalendarDays(anchorYmd, endYmd));
  return {
    years,
    months,
    weeks: Math.floor(remDays / 7),
    days: remDays % 7,
    remDaysAfterMonths: remDays,
  };
}

/** 推算目标日期在 todayYmd 当天或之后的下一次公历发生日。一次性直接返回原日期。 */
export function nextOccurrenceDate(
  targetDate: string,
  repeatType: CountdownRepeat,
  todayYmd: string,
): string {
  const target = parseYmd(targetDate);
  const today = parseYmd(todayYmd);
  if (!target || !today || repeatType === "none") return targetDate;

  if (repeatType === "yearly") {
    const thisYear = clampedYmd(today.y, target.m, target.d);
    if (diffCalendarDays(todayYmd, thisYear) >= 0) return thisYear;
    return clampedYmd(today.y + 1, target.m, target.d);
  }

  const thisMonth = clampedYmd(today.y, today.m, target.d);
  if (diffCalendarDays(todayYmd, thisMonth) >= 0) return thisMonth;
  const nextYear = today.m === 12 ? today.y + 1 : today.y;
  const nextMonth = today.m === 12 ? 1 : today.m + 1;
  return clampedYmd(nextYear, nextMonth, target.d);
}

/** 计算重复倒数日在 todayYmd 所处周期内已走过的进度（0..1）；一次性返回 null。 */
export function computeCycleProgress(
  targetDate: string,
  repeatType: CountdownRepeat,
  todayYmd: string,
): number | null {
  if (repeatType === "none") return null;
  const target = parseYmd(targetDate);
  if (!target || !parseYmd(todayYmd)) return null;

  const nextOcc = nextOccurrenceDate(targetDate, repeatType, todayYmd);
  if (nextOcc === todayYmd) return 1;
  const nextParsed = parseYmd(nextOcc);
  if (!nextParsed) return null;

  let prevOcc: string;
  if (repeatType === "yearly") {
    prevOcc = clampedYmd(nextParsed.y - 1, target.m, target.d);
  } else {
    const py = nextParsed.m === 1 ? nextParsed.y - 1 : nextParsed.y;
    const pm = nextParsed.m === 1 ? 12 : nextParsed.m - 1;
    prevOcc = clampedYmd(py, pm, target.d);
  }

  const total = diffCalendarDays(prevOcc, nextOcc);
  if (total <= 0) return null;
  const elapsed = diffCalendarDays(prevOcc, todayYmd);
  return Math.max(0, Math.min(1, elapsed / total));
}

function calcOccurrenceCount(
  targetDate: string,
  nextOcc: string,
  repeatType: CountdownRepeat,
): number | null {
  const t = parseYmd(targetDate);
  const n = parseYmd(nextOcc);
  if (!t || !n || repeatType === "none") return null;
  const count =
    repeatType === "yearly" ? n.y - t.y : (n.y - t.y) * 12 + (n.m - t.m);
  return count > 0 ? count : null;
}

/** 返回当前天数下有意义的单位切换循环列表（按 年→月→周→天 递进，避免无效空档）。 */
export function availableUnitModes(totalDays: number, span?: CalendarSpan): CountdownUnitMode[] {
  if (totalDays < 7) return ["days"];
  const totalMonths = span ? span.years * 12 + span.months : Math.floor(totalDays / 30);
  if (totalDays >= 365 || (span && span.years >= 1)) {
    return ["ymd", "months", "weeks", "days"];
  }
  if (totalMonths >= 1) {
    return ["days", "months", "weeks"];
  }
  return ["days", "weeks"];
}

/** 默认展示单位：满 1 年优先自适应 年·月·周·天；不足 1 年优先纯天数。 */
export function defaultUnitMode(totalDays: number): CountdownUnitMode {
  return totalDays >= 365 ? "ymd" : "days";
}

/** 把给定天数与公历拆分格式化为分段数字+单位，供卡片点击切换渲染。 */
export function formatDisplayParts(
  display: Pick<CountdownDisplay, "kind" | "days" | "span">,
  unitMode: CountdownUnitMode,
): UnitPart[] {
  if (display.kind === "today") return [];
  const modes = availableUnitModes(display.days, display.span);
  const eff: CountdownUnitMode = modes.includes(unitMode) ? unitMode : modes[0];

  if (eff === "days") {
    return [{ value: String(display.days), unit: "天" }];
  }
  if (eff === "months") {
    const totalMonths = display.span.years * 12 + display.span.months;
    const rem = display.span.remDaysAfterMonths;
    const parts: UnitPart[] = [];
    if (totalMonths > 0) parts.push({ value: String(totalMonths), unit: "月" });
    if (rem > 0 || parts.length === 0) parts.push({ value: String(rem), unit: "天" });
    return parts;
  }
  if (eff === "weeks") {
    const w = Math.floor(display.days / 7);
    const d = display.days % 7;
    const parts: UnitPart[] = [];
    if (w > 0) parts.push({ value: String(w), unit: "周" });
    if (d > 0 || parts.length === 0) parts.push({ value: String(d), unit: "天" });
    return parts;
  }

  // ymd：自适应只展示非零的 年 / 月 / 周 / 天 分量
  const { years, months, weeks, days } = display.span;
  const parts: UnitPart[] = [];
  if (years > 0) parts.push({ value: String(years), unit: "年" });
  if (months > 0) parts.push({ value: String(months), unit: "月" });
  if (weeks > 0) parts.push({ value: String(weeks), unit: "周" });
  if (days > 0 || parts.length === 0) parts.push({ value: String(days), unit: "天" });
  return parts;
}

/** 计算卡片展示文案与状态。 */
export function describeCountdown(
  item: Pick<Countdown, "target_date" | "mode" | "repeat_type">,
  todayYmd: string,
): CountdownDisplay {
  const cycleProgress = computeCycleProgress(item.target_date, item.repeat_type, todayYmd);

  if (item.mode === "countup") {
    const elapsed = diffCalendarDays(item.target_date, todayYmd);
    if (elapsed === 0) {
      return {
        kind: "today",
        days: 0,
        span: { years: 0, months: 0, weeks: 0, days: 0, remDaysAfterMonths: 0 },
        prefix: "",
        numberText: null,
        unit: "",
        headline: "就是今天",
        occurrenceDate: item.target_date,
        nextRepeatDate: null,
        nextRepeatDays: null,
        nextOccurrenceCount: null,
        cycleProgress,
        dateLabel: item.target_date,
      };
    }
    if (elapsed < 0) {
      const days = -elapsed;
      return {
        kind: "future",
        days,
        span: breakdownCalendarSpan(todayYmd, item.target_date),
        prefix: "",
        numberText: String(days),
        unit: "天后开始",
        headline: `${days} 天后开始`,
        occurrenceDate: item.target_date,
        nextRepeatDate: null,
        nextRepeatDays: null,
        nextOccurrenceCount: null,
        cycleProgress,
        dateLabel: item.target_date,
      };
    }
    const nextOcc =
      item.repeat_type !== "none"
        ? nextOccurrenceDate(item.target_date, item.repeat_type, todayYmd)
        : null;
    const nextDays = nextOcc ? diffCalendarDays(todayYmd, nextOcc) : null;
    const nextOccurrenceCount = nextOcc
      ? calcOccurrenceCount(item.target_date, nextOcc, item.repeat_type)
      : null;
    const dateLabel =
      nextOcc != null
        ? nextDays === 0
          ? "今天纪念日"
          : `下次 ${nextOcc.slice(5)} · ${nextDays} 天后`
        : item.target_date;
    return {
      kind: "elapsed",
      days: elapsed,
      span: breakdownCalendarSpan(item.target_date, todayYmd),
      prefix: "已过",
      numberText: String(elapsed),
      unit: "天",
      headline: `已过 ${elapsed} 天`,
      occurrenceDate: item.target_date,
      nextRepeatDate: nextOcc,
      nextRepeatDays: nextDays,
      nextOccurrenceCount,
      cycleProgress,
      dateLabel,
    };
  }

  // countdown
  const occ = nextOccurrenceDate(item.target_date, item.repeat_type, todayYmd);
  const delta = diffCalendarDays(todayYmd, occ);
  if (delta === 0) {
    return {
      kind: "today",
      days: 0,
      span: { years: 0, months: 0, weeks: 0, days: 0, remDaysAfterMonths: 0 },
      prefix: "",
      numberText: null,
      unit: "",
      headline: "就是今天",
      occurrenceDate: occ,
      nextRepeatDate: null,
      nextRepeatDays: null,
      nextOccurrenceCount: null,
      cycleProgress,
      dateLabel: occ,
    };
  }
  if (delta < 0) {
    const days = -delta;
    return {
      kind: "overdue",
      days,
      span: breakdownCalendarSpan(occ, todayYmd),
      prefix: "已过期",
      numberText: String(days),
      unit: "天",
      headline: `已过期 ${days} 天`,
      occurrenceDate: occ,
      nextRepeatDate: null,
      nextRepeatDays: null,
      nextOccurrenceCount: null,
      cycleProgress,
      dateLabel: occ,
    };
  }
  return {
    kind: "remaining",
    days: delta,
    span: breakdownCalendarSpan(todayYmd, occ),
    prefix: "还有",
    numberText: String(delta),
    unit: "天",
    headline: `还有 ${delta} 天`,
    occurrenceDate: occ,
    nextRepeatDate: null,
    nextRepeatDays: null,
    nextOccurrenceCount: null,
    cycleProgress,
    dateLabel: occ,
  };
}

/** 稳定排序：置顶在前，同组按 order_index 升序（NULL 置后），再按 id 升序。 */
export function sortCountdowns(items: Countdown[]): Countdown[] {
  return [...items].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const aNull = a.order_index == null;
    const bNull = b.order_index == null;
    if (aNull !== bNull) return aNull ? 1 : -1;
    if (a.order_index != null && b.order_index != null && a.order_index !== b.order_index) {
      return a.order_index - b.order_index;
    }
    return a.id - b.id;
  });
}

/**
 * 在筛选状态下拖拽重排某一组（置顶/未置顶）时，只置换可见卡片占用的槽位，
 * 避免打乱被筛选隐藏的其余卡片相对顺序。
 */
export function computeGroupReorderUpdates(
  allItems: Countdown[],
  groupPinned: boolean,
  newVisibleOrderIds: number[],
): { id: number; order_index: number }[] {
  const groupItems = sortCountdowns(allItems).filter((c) => Boolean(c.pinned) === groupPinned);
  const visibleSet = new Set(newVisibleOrderIds);
  const itemById = new Map(groupItems.map((c) => [c.id, c]));
  const orderedVisible = newVisibleOrderIds
    .map((id) => itemById.get(id))
    .filter((x): x is Countdown => x != null);

  let cursor = 0;
  const nextGroup = groupItems.map((item) => {
    if (!visibleSet.has(item.id)) return item;
    const replacement = orderedVisible[cursor++];
    return replacement ?? item;
  });

  return nextGroup.map((item, idx) => ({ id: item.id, order_index: idx }));
}

// ===== 提前提醒计算与周期锚点键去重 =====

export function isValidRemindDaysBefore(v: unknown): v is CountdownRemindDays {
  return typeof v === "number" && Number.isInteger(v) && VALID_REMIND_DAYS.has(v);
}

export function isValidRemindTime(s: string | null | undefined): s is string {
  return typeof s === "string" && REMIND_TIME_RE.test(s);
}

/** 纯 UTC 公历整日减法，避免夏令时与跨月/跨年/闰年偏移。 */
export function subtractCalendarDays(ymd: string, days: number): string {
  const p = parseYmd(ymd);
  if (!p) return ymd;
  const d = new Date(Date.UTC(p.y, p.m - 1, p.d - days));
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** 把本地 YYYY-MM-DD + HH:mm 转为 epoch 毫秒。 */
export function localYmdHmToMs(ymd: string, hhmm: string): number {
  const p = parseYmd(ymd);
  const m = REMIND_TIME_RE.exec(hhmm);
  if (!p || !m) return Number.NaN;
  return new Date(p.y, p.m - 1, p.d, Number(m[1]), Number(m[2]), 0, 0).getTime();
}

function localEndOfDayMs(ymd: string): number {
  const p = parseYmd(ymd);
  if (!p) return Number.NaN;
  return new Date(p.y, p.m - 1, p.d, 23, 59, 59, 999).getTime();
}

/** 提醒卡与去重统一 key。 */
export function countdownReminderKey(id: number, occurrenceKey: string): string {
  return `countdown:${id}:${occurrenceKey}`;
}

/** 列表卡片脚部与摘要用简短提醒文案（如「当天 09:00」「提前3天 09:00」）。 */
export function formatRemindBadgeLabel(daysBefore: number, remindTime: string): string {
  const prefix = daysBefore === 0 ? "当天" : `提前${daysBefore}天`;
  return `${prefix} ${remindTime}`;
}

/** 计算严格晚于 afterYmd 的下一次重复发生日（一次性返回 null）。 */
export function nextOccurrenceAfter(
  targetDate: string,
  repeatType: CountdownRepeat,
  afterYmd: string,
): string | null {
  if (repeatType === "none") return null;
  const nextDay = subtractCalendarDays(afterYmd, -1);
  return nextOccurrenceDate(targetDate, repeatType, nextDay);
}

/** 判断本次倒数日参数修改是否应重置已触发周期锚点键 remind_last_key。 */
export function shouldResetCountdownRemindKey(
  prev: Pick<Countdown, "target_date" | "mode" | "repeat_type" | "remind_days_before" | "remind_time">,
  next: Pick<Countdown, "target_date" | "mode" | "repeat_type" | "remind_days_before" | "remind_time">,
): boolean {
  return (
    prev.target_date !== next.target_date ||
    prev.mode !== next.mode ||
    prev.repeat_type !== next.repeat_type ||
    prev.remind_days_before !== next.remind_days_before ||
    prev.remind_time !== next.remind_time
  );
}

export interface CountdownReminderEval {
  due: boolean;
  occurrenceKey: string;
  remindDate: string;
  remindAtMs: number;
  daysRemaining: number;
  nextWakeAtMs: number | null;
}

export type CountdownReminderFields = Pick<
  Countdown,
  "target_date" | "mode" | "repeat_type" | "remind_days_before" | "remind_time" | "remind_last_key"
>;

/** 确定当前周期待提醒的目标发生日锚点键；不可提醒时返回 null。 */
export function resolveReminderOccurrence(
  item: CountdownReminderFields,
  todayYmd: string,
): string | null {
  if (!isValidRemindDaysBefore(item.remind_days_before)) return null;
  if (!isValidRemindTime(item.remind_time)) return null;
  if (!isValidYmd(item.target_date)) return null;

  if (item.repeat_type === "none") {
    // 一次性正数纪念日（目标日已过去）没有后续目标日，不触发提醒。
    if (item.mode === "countup" && diffCalendarDays(todayYmd, item.target_date) < 0) {
      return null;
    }
    return item.target_date;
  }

  return nextOccurrenceDate(item.target_date, item.repeat_type, todayYmd);
}

/**
 * 评估单条倒数日在给定本地时刻 now 下的提醒状态：
 * - 触发窗口为 [发生日 - 提前天数 @ HH:mm, 发生日 23:59:59.999]；
 * - 窗口内且 remind_last_key !== occurrenceKey → 命中（支持跨天/晚开机补弹）；
 * - 点击「知道了」写入 remind_last_key = occurrenceKey 后，本周期不再触发；
 * - 重复倒数日跨入下一周期后 occurrenceKey 自动推进，自动重武装。
 */
export function evaluateCountdownReminder(
  item: CountdownReminderFields,
  now: Date,
): CountdownReminderEval | null {
  const todayYmd = toLocalYmd(now);
  const occ = resolveReminderOccurrence(item, todayYmd);
  if (!occ) return null;

  const daysBefore = item.remind_days_before as CountdownRemindDays;
  const time = item.remind_time as string;
  const remindDate = subtractCalendarDays(occ, daysBefore);
  const remindAtMs = localYmdHmToMs(remindDate, time);
  const windowEndMs = localEndOfDayMs(occ);
  if (!Number.isFinite(remindAtMs) || !Number.isFinite(windowEndMs)) return null;

  const nowMs = now.getTime();
  const daysRemaining = Math.max(0, diffCalendarDays(todayYmd, occ));

  if (item.remind_last_key === occ) {
    const nextOcc = nextOccurrenceAfter(item.target_date, item.repeat_type, occ);
    const nextWakeAtMs = nextOcc
      ? localYmdHmToMs(subtractCalendarDays(nextOcc, daysBefore), time)
      : null;
    return {
      due: false,
      occurrenceKey: occ,
      remindDate,
      remindAtMs,
      daysRemaining,
      nextWakeAtMs: nextWakeAtMs != null && Number.isFinite(nextWakeAtMs) ? nextWakeAtMs : null,
    };
  }

  if (nowMs >= remindAtMs && nowMs <= windowEndMs) {
    return {
      due: true,
      occurrenceKey: occ,
      remindDate,
      remindAtMs,
      daysRemaining,
      nextWakeAtMs: nowMs,
    };
  }

  if (nowMs < remindAtMs) {
    return {
      due: false,
      occurrenceKey: occ,
      remindDate,
      remindAtMs,
      daysRemaining,
      nextWakeAtMs: remindAtMs,
    };
  }

  // 一次性倒数日已过发生日 23:59:59，不再补弹过期提醒。
  return {
    due: false,
    occurrenceKey: occ,
    remindDate,
    remindAtMs,
    daysRemaining: 0,
    nextWakeAtMs: null,
  };
}

export interface DueCountdownReminder {
  item: Countdown;
  occurrenceKey: string;
  daysRemaining: number;
  remindDate: string;
}

/** 返回所有在 now 时刻命中提醒窗口且本周期尚未确认的倒数日。 */
export function getDueCountdownReminders(items: Countdown[], now: Date): DueCountdownReminder[] {
  const out: DueCountdownReminder[] = [];
  for (const item of items) {
    const ev = evaluateCountdownReminder(item, now);
    if (ev && ev.due) {
      out.push({
        item,
        occurrenceKey: ev.occurrenceKey,
        daysRemaining: ev.daysRemaining,
        remindDate: ev.remindDate,
      });
    }
  }
  return out;
}

/** 返回所有倒数日中最早的下一次提醒唤醒 epoch 毫秒；无待提醒项返回 null。 */
export function getNextCountdownWakeMs(
  items: Countdown[],
  now: Date,
  ignoreKeys?: Set<string>,
): number | null {
  const nowMs = now.getTime();
  let next: number | null = null;
  for (const item of items) {
    const ev = evaluateCountdownReminder(item, now);
    if (!ev) continue;
    // 当前周期已投递待用户点击「知道了」的卡片不重复设「立刻唤醒」定时器
    if (ev.due && ignoreKeys?.has(countdownReminderKey(item.id, ev.occurrenceKey))) {
      continue;
    }
    const candidate = ev.due ? nowMs : ev.nextWakeAtMs;
    if (candidate == null || !Number.isFinite(candidate)) continue;
    if (candidate <= nowMs) return nowMs;
    if (next === null || candidate < next) next = candidate;
  }
  return next;
}
