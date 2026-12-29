// 1.7.0：月度树详情弹窗纯业务逻辑层。
// 全部为无副作用纯函数，严守 ADR-0002（树体与分类统计排除习惯及有未删子任务的父 Project），
// 并支持按 includeHabits 开关驱动月历热力、日时段热力与星期节奏。
import type { Transaction } from "../types/transaction";
import { getSlotBounds, type SlotBounds } from "../utils/slotBounds";
import { historyTimestampOf, isHabitRecord } from "./historyService";
import { dayKeyOf } from "./statsService";
import { filterTreeRows, monthKeyOf } from "./treeService";

export interface MonthCategoryCounts {
  next: number;
  project: number;
  /** 当月已完结的父 Project 数（含空项目，仅作说明注脚，不与子任务重复相加）。 */
  completedProjects: number;
  waiting: number;
  someday: number;
  other: number;
}

export interface MonthHourBin {
  startHour: number;
  endHour: number;
  isRest: boolean;
  count: number;
  /** 该小时在当月出现过完成记录的不同天数。 */
  activeDays: number;
  /** 按当月热力活跃天数平均（count / heatActiveDays）。 */
  activeDayAvg: number;
  /** 仅统计有记录日子的单日件数中位数（无样本为 0，避免大量 0 拉平）。 */
  medianActiveDay: number;
  items: Transaction[];
}

export interface MonthWeekdayBin {
  /** 0 = 周一 .. 6 = 周日 */
  weekday: number;
  label: string;
  count: number;
}

export interface MonthSlotShare {
  slot: "morning" | "noon" | "evening" | "rest";
  label: string;
  count: number;
  pct: number;
}

export interface MonthMomComparison {
  prevMonthKey: string;
  prevCount: number;
  currentCount: number;
  diff: number;
  /** prevCount === 0 时为 null，避免展示失真的暴涨百分比。 */
  pct: number | null;
  /** 当月为同期对比（1..今天号数），往月为整月对比。 */
  isSamePeriod: boolean;
}

export interface MonthTreeReport {
  monthKey: string;
  year: number;
  month0: number;
  daysInMonth: number;
  elapsedDays: number;
  /** 树生长口径总数（排除习惯与有未删子任务的父 Project）。 */
  treeTotal: number;
  treeActiveDays: number;
  categories: MonthCategoryCounts;
  /** 独立习惯打卡汇总（不混入 treeTotal）。 */
  habitCount: number;
  habitActiveDays: number;
  /** 热力/节奏/均值口径（受 includeHabits 控制）。 */
  heatTotal: number;
  heatActiveDays: number;
  dailyAvgActive: number;
  dailyMedianActive: number;
  peakDay: { dayKey: string; label: string; count: number } | null;
  longestStreak: number;
  mom: MonthMomComparison | null;
  buckets: Map<string, Transaction[]>;
  hourBins: MonthHourBin[];
  hourMean: number;
  hourMedianActive: number;
  slotShare: MonthSlotShare[];
  peakSlot: MonthSlotShare | null;
  weekdays: MonthWeekdayBin[];
  peakWeekday: { label: string; count: number } | null;
}

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"] as const;
const SLOT_LABELS: Record<MonthSlotShare["slot"], string> = {
  morning: "早",
  noon: "午",
  evening: "晚",
  rest: "休",
};

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseMonthKey(monthKey: string): { year: number; month0: number } {
  const [y, m] = monthKey.split("-").map(Number);
  return { year: y, month0: m - 1 };
}

function prevMonthKeyOf(year: number, month0: number): string {
  const d = new Date(year, month0 - 1, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** 计算正数数组的中位数；空数组返回 0。 */
export function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** 由去重本地日期键列表（YYYY-MM-DD）计算最长连续活跃天数。 */
export function computeLongestStreak(dayKeys: Iterable<string>): number {
  const sorted = [...new Set(dayKeys)].sort();
  if (sorted.length === 0) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    const [py, pm, pd] = sorted[i - 1].split("-").map(Number);
    const [cy, cm, cd] = sorted[i].split("-").map(Number);
    const prevMs = Date.UTC(py, pm - 1, pd);
    const curMs = Date.UTC(cy, cm - 1, cd);
    if (curMs - prevMs === 86_400_000) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

function byTimeAsc(a: Transaction, b: Transaction): number {
  const diff = historyTimestampOf(a).getTime() - historyTimestampOf(b).getTime();
  return diff !== 0 ? diff : a.id - b.id;
}

function shortDayLabel(dayKey: string): string {
  const [, m, d] = dayKey.split("-").map(Number);
  return `${m}/${d}`;
}

/** 构建指定自然月（YYYY-MM）的完整详情报告。 */
export function buildMonthTreeReport(
  rows: Transaction[],
  monthKey: string,
  includeHabits: boolean,
  now: Date = new Date(),
  bounds: SlotBounds = getSlotBounds(),
): MonthTreeReport {
  const { year, month0 } = parseMonthKey(monthKey);
  const daysInMonth = new Date(year, month0 + 1, 0).getDate();
  const curMonthKey = monthKeyOf(now);
  const isCurrentMonth = monthKey === curMonthKey;
  const elapsedDays = isCurrentMonth ? Math.min(daysInMonth, now.getDate()) : monthKey > curMonthKey ? 0 : daysInMonth;

  // 1. 树生长口径 + 分类构成（严守 ADR-0002，排除习惯与有未删子任务的父 Project）
  const treeRows = filterTreeRows(rows);
  const categories: MonthCategoryCounts = {
    next: 0,
    project: 0,
    completedProjects: 0,
    waiting: 0,
    someday: 0,
    other: 0,
  };
  const treeDaySet = new Set<string>();
  let treeTotal = 0;

  // 上月同期/整月计数（仅用 treeRows，确保与顶部主数字同口径）
  const prevKey = prevMonthKeyOf(year, month0);
  const { year: prevY, month0: prevM0 } = parseMonthKey(prevKey);
  const prevDaysInMonth = new Date(prevY, prevM0 + 1, 0).getDate();
  const prevCutoffDay = isCurrentMonth ? Math.min(now.getDate(), prevDaysInMonth) : prevDaysInMonth;
  let prevCount = 0;

  for (const t of treeRows) {
    const dt = historyTimestampOf(t);
    const dk = dayKeyOf(dt);
    const mk = dk.slice(0, 7);
    if (mk === prevKey) {
      if (dt.getDate() <= prevCutoffDay) prevCount++;
      continue;
    }
    if (mk !== monthKey) continue;
    treeTotal++;
    treeDaySet.add(dk);
    if (t.parent_id != null) {
      categories.project++;
    } else if (t.category === "next_action") {
      categories.next++;
    } else if (t.category === "project") {
      categories.project++;
    } else if (t.category === "waiting") {
      categories.waiting++;
    } else if (t.category === "someday") {
      categories.someday++;
    } else {
      categories.other++;
    }
  }

  // 统计当月已完结的父 Project 数（包含空项目与有子任务的父项目，仅作括号轻注）
  for (const t of rows) {
    if (t.deleted || t.status !== "completed" || isHabitRecord(t)) continue;
    if (t.category !== "project") continue;
    if (dayKeyOf(historyTimestampOf(t)).slice(0, 7) === monthKey) {
      categories.completedProjects++;
    }
  }

  // 2. 独立习惯汇总（不混入 treeTotal）
  const habitDaySet = new Set<string>();
  let habitCount = 0;
  for (const t of rows) {
    if (t.deleted || t.status !== "completed" || !isHabitRecord(t)) continue;
    const dk = dayKeyOf(historyTimestampOf(t));
    if (dk.slice(0, 7) !== monthKey) continue;
    habitCount++;
    habitDaySet.add(dk);
  }

  // 3. 热力 / 时段 / 星期分布（复用 filterTreeRows 防父子双计，含习惯时再叠加习惯打卡，确保与顶部主数字严丝合缝）
  const baseHeatRows = includeHabits
    ? [
        ...treeRows,
        ...rows.filter((t) => !t.deleted && t.status === "completed" && isHabitRecord(t)),
      ]
    : treeRows;
  const heatRows = baseHeatRows
    .filter((t) => dayKeyOf(historyTimestampOf(t)).slice(0, 7) === monthKey)
    .sort(byTimeAsc);

  const buckets = new Map<string, Transaction[]>();
  const weekdayCounts = [0, 0, 0, 0, 0, 0, 0];
  const slotCounts: Record<MonthSlotShare["slot"], number> = {
    morning: 0,
    noon: 0,
    evening: 0,
    rest: 0,
  };

  // 小时桶：休息段合并格 + morningStart..23 逐小时格
  const restBin: {
    startHour: number;
    endHour: number;
    isRest: boolean;
    items: Transaction[];
    dayCounts: Map<string, number>;
  } = {
    startHour: 0,
    endHour: bounds.morningStart,
    isRest: true,
    items: [],
    dayCounts: new Map(),
  };
  const rawHourBins = [restBin];
  for (let h = bounds.morningStart; h < 24; h++) {
    rawHourBins.push({
      startHour: h,
      endHour: h + 1,
      isRest: false,
      items: [],
      dayCounts: new Map(),
    });
  }

  for (const t of heatRows) {
    const dt = historyTimestampOf(t);
    const dk = dayKeyOf(dt);
    const list = buckets.get(dk);
    if (list) list.push(t);
    else buckets.set(dk, [t]);

    const wd = (dt.getDay() + 6) % 7; // 周一 = 0
    weekdayCounts[wd]++;

    const h = dt.getHours();
    if (h < bounds.morningStart) slotCounts.rest++;
    else if (h < bounds.noonStart) slotCounts.morning++;
    else if (h < bounds.eveningStart) slotCounts.noon++;
    else slotCounts.evening++;

    const bin = h < bounds.morningStart ? restBin : rawHourBins[1 + h - bounds.morningStart];
    bin.items.push(t);
    bin.dayCounts.set(dk, (bin.dayCounts.get(dk) ?? 0) + 1);
  }

  const heatTotal = heatRows.length;
  const heatActiveDays = buckets.size;
  const dailyCounts = [...buckets.values()].map((list) => list.length);
  const dailyAvgActive = heatActiveDays > 0 ? heatTotal / heatActiveDays : 0;
  const dailyMedianActive = medianOf(dailyCounts);

  let peakDay: MonthTreeReport["peakDay"] = null;
  for (const [dk, list] of buckets.entries()) {
    if (!peakDay || list.length > peakDay.count || (list.length === peakDay.count && dk > peakDay.dayKey)) {
      peakDay = { dayKey: dk, label: shortDayLabel(dk), count: list.length };
    }
  }

  const longestStreak = computeLongestStreak(buckets.keys());

  const hourBins: MonthHourBin[] = rawHourBins.map((b) => {
    const count = b.items.length;
    return {
      startHour: b.startHour,
      endHour: b.endHour,
      isRest: b.isRest,
      count,
      activeDays: b.dayCounts.size,
      activeDayAvg: heatActiveDays > 0 ? count / heatActiveDays : 0,
      medianActiveDay: medianOf([...b.dayCounts.values()]),
      items: b.items,
    };
  });
  const hourMean = hourBins.length > 0 ? heatTotal / hourBins.length : 0;
  const hourMedianActive = medianOf(hourBins.map((b) => b.count).filter((c) => c > 0));

  const slotOrder: MonthSlotShare["slot"][] = ["morning", "noon", "evening", "rest"];
  const slotShare: MonthSlotShare[] = slotOrder.map((slot) => ({
    slot,
    label: SLOT_LABELS[slot],
    count: slotCounts[slot],
    pct: heatTotal > 0 ? Math.round((slotCounts[slot] / heatTotal) * 100) : 0,
  }));
  const peakSlot =
    heatTotal > 0
      ? slotShare.reduce((best, cur) => (cur.count > best.count ? cur : best), slotShare[0])
      : null;

  const weekdays: MonthWeekdayBin[] = weekdayCounts.map((count, weekday) => ({
    weekday,
    label: WEEKDAY_LABELS[weekday],
    count,
  }));
  const maxWk = Math.max(0, ...weekdayCounts);
  const peakWeekday =
    maxWk > 0
      ? (() => {
          const idx = weekdayCounts.indexOf(maxWk);
          return { label: `周${WEEKDAY_LABELS[idx]}`, count: maxWk };
        })()
      : null;

  const mom: MonthMomComparison | null =
    prevCount === 0 && treeTotal === 0
      ? null
      : {
          prevMonthKey: prevKey,
          prevCount,
          currentCount: treeTotal,
          diff: treeTotal - prevCount,
          pct: prevCount > 0 ? Math.round(((treeTotal - prevCount) / prevCount) * 100) : null,
          isSamePeriod: isCurrentMonth,
        };

  return {
    monthKey,
    year,
    month0,
    daysInMonth,
    elapsedDays,
    treeTotal,
    treeActiveDays: treeDaySet.size,
    categories,
    habitCount,
    habitActiveDays: habitDaySet.size,
    heatTotal,
    heatActiveDays,
    dailyAvgActive,
    dailyMedianActive,
    peakDay,
    longestStreak,
    mom,
    buckets,
    hourBins,
    hourMean,
    hourMedianActive,
    slotShare,
    peakSlot,
    weekdays,
    peakWeekday,
  };
}
