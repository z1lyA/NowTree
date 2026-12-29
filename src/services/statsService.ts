// 1.4.0：Stats 统计的纯业务逻辑层。全部为无副作用纯函数，聚合在前端做（T3）。
// 约定：
//   - 「完成」一律按 completed_time 的**本地日期/钟点**归类（P9：补做记在实际完成日）；
//   - 「包含习惯」与历史弹窗共用同一个开关，习惯打卡记录靠 isHabitRecord 识别；
//   - converted_at 只有 1.4.0 之后转换的事务才有值，老数据为 null，一律不参与转化统计。
import type { Transaction } from "../types/transaction";
import { getSlotBounds, type SlotBounds } from "../utils/slotBounds";
import { historyTimestampOf, isHabitRecord } from "./historyService";
import { filterTreeRows } from "./treeService";

const DAY_MS = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** 本地日期键 YYYY-MM-DD。 */
export function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 多路数据源（历史 / 工作视图 / Inbox）按 id 去重合并。 */
export function mergeRows(...lists: Transaction[][]): Transaction[] {
  const map = new Map<number, Transaction>();
  for (const list of lists) for (const t of list) map.set(t.id, t);
  return [...map.values()];
}

function byTimeAsc(a: Transaction, b: Transaction): number {
  const diff = historyTimestampOf(a).getTime() - historyTimestampOf(b).getTime();
  return diff !== 0 ? diff : a.id - b.id;
}

/** 参与热力的完成记录：已完成、未删、按开关过滤习惯。 */
export function completedForHeat(rows: Transaction[], includeHabits: boolean): Transaction[] {
  return rows.filter(
    (t) => !t.deleted && t.status === "completed" && (includeHabits || !isHabitRecord(t)),
  );
}

// ---------------------------------------------------------------- 热力

/** 固定四档（不按当月最大值缩放，月与月之间可直接比较）：1 / 2–3 / 4–6 / 7+。 */
export function heatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

/** 按本地日期分组（组内按完成时间升序）。 */
export function bucketByDay(
  rows: Transaction[],
  includeHabits: boolean,
): Map<string, Transaction[]> {
  const map = new Map<string, Transaction[]>();
  for (const t of completedForHeat(rows, includeHabits).sort(byTimeAsc)) {
    const key = dayKeyOf(historyTimestampOf(t));
    const list = map.get(key);
    if (list) list.push(t);
    else map.set(key, [t]);
  }
  return map;
}

export interface HourCell {
  /** 起始钟点（含）。 */
  startHour: number;
  /** 结束钟点（不含）；休息格 = morningStart，其余格 = startHour + 1。 */
  endHour: number;
  /** 休息格：0 点到 morningStart 合并成一格（凌晨常年空着，合并后不占位，有数据时仍可点开）。 */
  isRest: boolean;
  items: Transaction[];
}

/**
 * 某一天的钟点格：[休息合并格] + morningStart..23 逐小时格。
 * 分界取自用户的时段设置，因此格数随设置变化（默认 1 + 18）。
 */
export function buildHourCells(
  dayRows: Transaction[],
  bounds: SlotBounds = getSlotBounds(),
): HourCell[] {
  const sorted = [...dayRows].sort(byTimeAsc);
  const rest: HourCell = {
    startHour: 0,
    endHour: bounds.morningStart,
    isRest: true,
    items: [],
  };
  const cells: HourCell[] = [rest];
  for (let h = bounds.morningStart; h < 24; h++) {
    cells.push({ startHour: h, endHour: h + 1, isRest: false, items: [] });
  }
  for (const t of sorted) {
    const hour = historyTimestampOf(t).getHours();
    const cell = hour < bounds.morningStart ? rest : cells[1 + hour - bounds.morningStart];
    cell.items.push(t);
  }
  return cells;
}

export interface MonthCell {
  dayKey: string;
  day: number;
}

/**
 * 月历网格（周一为一周起点，与每周回顾一致）：前置 null 作为占位空格。
 * 末尾不补空格，由 CSS grid 自然收尾。
 */
export function buildMonthGrid(year: number, month0: number): (MonthCell | null)[] {
  const first = new Date(year, month0, 1);
  const lead = (first.getDay() + 6) % 7; // 周一 = 0
  const days = new Date(year, month0 + 1, 0).getDate();
  const cells: (MonthCell | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) {
    cells.push({ dayKey: `${year}-${pad2(month0 + 1)}-${pad2(d)}`, day: d });
  }
  return cells;
}

/** 有完成记录的最早月份，用于限制向前翻页；无数据返回 null。 */
export function earliestDataMonth(
  buckets: Map<string, Transaction[]>,
): { year: number; month0: number } | null {
  let min: string | null = null;
  for (const key of buckets.keys()) if (min === null || key < min) min = key;
  if (!min) return null;
  const [y, m] = min.split("-").map(Number);
  return { year: y, month0: m - 1 };
}

// ---------------------------------------------------------------- 灵感转化

export interface DestinationCounts {
  next: number;
  project: number;
  waiting: number;
  someday: number;
}

export interface PeriodConversion {
  /** 本期转出条数（按 converted_at 落在本期）。 */
  converted: number;
  /** 平均在 Inbox 里躺了多少天；无样本为 null。 */
  avgDays: number | null;
  /** 转化率 0–1：本期收集的灵感里已被处理的占比；分母为 0 为 null。 */
  rate: number | null;
  /** 本期转出的去向分布（子任务归入 project）。 */
  destinations: DestinationCounts;
}

export interface ConversionStats {
  week: PeriodConversion;
  month: PeriodConversion;
}

/** 本周一 00:00（本地）。 */
export function startOfWeek(now: Date): Date {
  const lead = (now.getDay() + 6) % 7;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - lead, 0, 0, 0, 0);
}

export function startOfMonth(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
}

function destinationOf(t: Transaction): keyof DestinationCounts | null {
  if (t.parent_id != null) return "project";
  switch (t.category) {
    case "next_action":
      return "next";
    case "project":
      return "project";
    case "waiting":
      return "waiting";
    case "someday":
      return "someday";
    default:
      return null;
  }
}

function periodConversion(rows: Transaction[], from: Date | null): PeriodConversion {
  const fromMs = from ? from.getTime() : Number.NEGATIVE_INFINITY;
  const destinations: DestinationCounts = { next: 0, project: 0, waiting: 0, someday: 0 };
  let converted = 0;
  let lagSum = 0;
  for (const t of rows) {
    if (t.deleted || !t.converted_at) continue;
    const at = new Date(t.converted_at).getTime();
    if (Number.isNaN(at) || at < fromMs) continue;
    converted++;
    const lag = at - new Date(t.created_time).getTime();
    lagSum += Number.isNaN(lag) ? 0 : Math.max(0, lag);
    const dest = destinationOf(t);
    if (dest) destinations[dest]++;
  }

  // 转化率只统计「走 Inbox 流程」的事务：已转出（converted_at 非空）或仍在 Inbox。
  // 直接在 Next / Project 新建的事务从未进过 Inbox，放进分母会把比率虚低。
  let cohort = 0;
  let cohortDone = 0;
  for (const t of rows) {
    if (t.deleted) continue;
    const viaInbox = t.status === "inbox" || Boolean(t.converted_at);
    if (!viaInbox) continue;
    if (new Date(t.created_time).getTime() < fromMs) continue;
    cohort++;
    if (t.converted_at) cohortDone++;
  }

  return {
    converted,
    avgDays: converted > 0 ? lagSum / converted / DAY_MS : null,
    rate: cohort > 0 ? cohortDone / cohort : null,
    destinations,
  };
}

export function conversionStats(rows: Transaction[], now: Date = new Date()): ConversionStats {
  return {
    week: periodConversion(rows, startOfWeek(now)),
    month: periodConversion(rows, startOfMonth(now)),
  };
}

/** 1.7.0：统计有史以来全部灵感转化汇总（供 Stats「总览」页使用）。 */
export function allTimeConversionStats(rows: Transaction[]): PeriodConversion {
  return periodConversion(rows, null);
}

// ---------------------------------------------------------------- 清理

export interface StaleItem {
  title: string;
  days: number;
}

export interface CleanupStats {
  /** 已完成总数（受「包含习惯」开关影响）。 */
  completedTotal: number;
  oldestInbox: StaleItem | null;
  oldestWaiting: StaleItem | null;
  oldestSomeday: StaleItem | null;
  /** 每类最久未处理的前 4 项（按 created_time 升序），供积压清单卡展示。 */
  topInbox: StaleItem[];
  topWaiting: StaleItem[];
  topSomeday: StaleItem[];
}

function stalestList(rows: Transaction[], now: Date, limit = 4): StaleItem[] {
  return [...rows]
    .sort((a, b) => (a.created_time < b.created_time ? -1 : a.created_time > b.created_time ? 1 : a.id - b.id))
    .slice(0, limit)
    .map((t) => ({
      title: t.title,
      days: Math.max(0, Math.floor((now.getTime() - new Date(t.created_time).getTime()) / DAY_MS)),
    }));
}

export function cleanupStats(
  rows: Transaction[],
  includeHabits: boolean,
  now: Date = new Date(),
): CleanupStats {
  const live = rows.filter((t) => !t.deleted);
  const topInbox = stalestList(
    live.filter((t) => t.status === "inbox"),
    now,
  );
  // Waiting / Someday 只看「还没做完」的顶层条目；天数从收集时间算起（updated_time 会被任何编辑刷新，不可信）。
  const topWaiting = stalestList(
    live.filter((t) => t.status === "active" && t.category === "waiting" && t.parent_id == null),
    now,
  );
  const topSomeday = stalestList(
    live.filter((t) => t.status === "active" && t.category === "someday" && t.parent_id == null),
    now,
  );
  return {
    completedTotal: completedForHeat(rows, includeHabits).length,
    oldestInbox: topInbox[0] ?? null,
    oldestWaiting: topWaiting[0] ?? null,
    oldestSomeday: topSomeday[0] ?? null,
    topInbox,
    topWaiting,
    topSomeday,
  };
}

// ---------------------------------------------------------------- 完成概况

export interface CompletionSummary {
  today: number;
  week: number;
  month: number;
}

/** 统计今日 / 本周（周一起算）/ 本月已完成条数，与热力图同口径（受「包含习惯」开关控制）。 */
export function completionSummary(
  rows: Transaction[],
  includeHabits: boolean,
  now: Date = new Date(),
): CompletionSummary {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const weekStart = startOfWeek(now).getTime();
  const monthStart = startOfMonth(now).getTime();
  let today = 0;
  let week = 0;
  let month = 0;
  for (const t of completedForHeat(rows, includeHabits)) {
    const ms = historyTimestampOf(t).getTime();
    if (ms >= todayStart) today++;
    if (ms >= weekStart) week++;
    if (ms >= monthStart) month++;
  }
  return { today, week, month };
}

export interface AllTimeCompletionStats {
  /** 普通事务总数（排除习惯与有未删子任务的父 Project，防父子双计）。 */
  treeTotal: number;
  activeDays: number;
  activeMonths: number;
  next: number;
  project: number;
  completedProjects: number;
  waiting: number;
  someday: number;
  habitCount: number;
  habitDays: number;
  /** 受 includeHabits 控制的展示总数（含习惯时 = treeTotal + habitCount）。 */
  displayTotal: number;
}

/** 1.7.0：统计有史以来累计完成概况与各分类总数（供 Stats「总览」页使用）。 */
export function allTimeCompletionStats(
  rows: Transaction[],
  includeHabits: boolean,
): AllTimeCompletionStats {
  const treeRows = filterTreeRows(rows);
  const days = new Set<string>();
  const months = new Set<string>();
  let next = 0;
  let project = 0;
  let waiting = 0;
  let someday = 0;

  for (const t of treeRows) {
    const dk = dayKeyOf(historyTimestampOf(t));
    days.add(dk);
    months.add(dk.slice(0, 7));
    if (t.parent_id != null || t.category === "project") project++;
    else if (t.category === "next_action") next++;
    else if (t.category === "waiting") waiting++;
    else if (t.category === "someday") someday++;
  }

  let completedProjects = 0;
  let habitCount = 0;
  const habitDays = new Set<string>();
  for (const t of rows) {
    if (t.deleted || t.status !== "completed") continue;
    if (isHabitRecord(t)) {
      habitCount++;
      habitDays.add(dayKeyOf(historyTimestampOf(t)));
    } else if (t.category === "project") {
      completedProjects++;
    }
  }

  const treeTotal = treeRows.length;
  return {
    treeTotal,
    activeDays: days.size,
    activeMonths: months.size,
    next,
    project,
    completedProjects,
    waiting,
    someday,
    habitCount,
    habitDays: habitDays.size,
    displayTotal: includeHabits ? treeTotal + habitCount : treeTotal,
  };
}
