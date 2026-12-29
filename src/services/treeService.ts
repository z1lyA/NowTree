// 1.5.0 / 1.7.0：月度尤加利树纯业务逻辑层。
// 全部为无副作用纯函数，复用 historyService / statsService / slotBounds 的本地日期与时段口径，
// 供侧栏当月树与 Stats「林子」共享，保证数据完全一致（严守 ADR-0002 生长口径与 ADR-0003 氛围口径）。
import type { Transaction } from "../types/transaction";
import type { ClockSlot } from "../utils/clock";
import { getSlotBounds, type SlotBounds } from "../utils/slotBounds";
import { historyTimestampOf, isHabitRecord } from "./historyService";
import { dayKeyOf } from "./statsService";

export interface TreeConfig {
  /** 满树所需的活跃天数基准（默认 24，按实测 2026-11=24 天、12 月截至 22 日=21 天校准）。 */
  fullD: number;
  /** 满叶所需的完成件数基准（默认 100，按实测 2026-11=118 件、12 月截至 22 日=97 件校准）。 */
  fullI: number;
  /** 开始显现花果的树高比例门槛（默认 0.65）。 */
  bloomAt: number;
  /** 当月月初的日历进度 cap 保底（默认 0.06，防止第 1 天嫩芽不可见）。 */
  minCap: number;
}

export const TREE_CONFIG: TreeConfig = {
  fullD: 24,
  fullI: 100,
  bloomAt: 0.65,
  minCap: 0.06,
};

export type TreeStage = "sprout" | "leaf" | "bloom";

export interface TreeGrowth {
  height: number; // 0..1, min(activeDays / fullD, cap)
  leaf: number; // 0..1, min(doneCount / fullI, 1)
  bloom: number; // 0..1, height >= bloomAt 起线性爬升
  cap: number; // 当月 max(minCap, day/daysInMonth)；往月固定 1
  stage: TreeStage;
}

export interface MonthlyTreeSummary {
  monthKey: string; // YYYY-MM（本地自然月）
  activeDays: number;
  doneCount: number;
  isCurrentMonth: boolean;
  growth: TreeGrowth;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

/** 本地自然月键 YYYY-MM。 */
export function monthKeyOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** 计算指定月份的树高日历进度上限 cap：当月保底 minCap，往月固定 1。 */
export function monthCap(
  monthKey: string,
  now: Date = new Date(),
  cfg: TreeConfig = TREE_CONFIG,
): number {
  const curKey = monthKeyOf(now);
  if (monthKey < curKey) return 1;
  if (monthKey > curKey) return cfg.minCap;
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Math.max(cfg.minCap, clamp01(now.getDate() / daysInMonth));
}

/**
 * 过滤参与月度树统计的有效完成记录：
 * - 仅保留 !deleted && status === "completed"
 * - 排除习惯打卡记录（习惯不推进树体）
 * - 排除存在至少一条未删子任务的父 Project 行（防项目完结时父子双计）
 * 进行中 Project 的已完成子任务即使未归档（archived_at === null）也会立即计入。
 */
export function filterTreeRows(rows: Transaction[]): Transaction[] {
  const parentsWithChildren = new Set<number>();
  for (const t of rows) {
    if (!t.deleted && t.parent_id != null) {
      parentsWithChildren.add(t.parent_id);
    }
  }
  return rows.filter((t) => {
    if (t.deleted || t.status !== "completed") return false;
    if (isHabitRecord(t)) return false;
    if (t.category === "project" && parentsWithChildren.has(t.id)) return false;
    return true;
  });
}

/** 由活跃天数、完成件数与日历封顶 cap 计算树的三维生长状态。 */
export function computeTreeGrowth(
  activeDays: number,
  doneCount: number,
  cap: number,
  cfg: TreeConfig = TREE_CONFIG,
): TreeGrowth {
  const safeCap = clamp01(cap);
  const rawHeight = cfg.fullD > 0 ? Math.max(0, activeDays) / cfg.fullD : 0;
  const height = clamp01(Math.min(rawHeight, safeCap));

  const rawLeaf = cfg.fullI > 0 ? Math.max(0, doneCount) / cfg.fullI : 0;
  const leaf = clamp01(rawLeaf);

  const bloom =
    height < cfg.bloomAt
      ? 0
      : cfg.bloomAt >= 1
        ? 1
        : clamp01((height - cfg.bloomAt) / (1 - cfg.bloomAt));

  const stage: TreeStage =
    bloom > 0 ? "bloom" : doneCount > 0 && height >= 0.25 ? "leaf" : "sprout";

  return { height, leaf, bloom, cap: safeCap, stage };
}

/** 汇总指定自然月（YYYY-MM）的活跃天数、完成件数与生长状态。 */
export function summarizeMonthTree(
  rows: Transaction[],
  monthKey: string,
  now: Date = new Date(),
  cfg: TreeConfig = TREE_CONFIG,
): MonthlyTreeSummary {
  const days = new Set<string>();
  let doneCount = 0;

  for (const t of filterTreeRows(rows)) {
    const dk = dayKeyOf(historyTimestampOf(t));
    if (dk.slice(0, 7) !== monthKey) continue;
    days.add(dk);
    doneCount++;
  }

  const activeDays = days.size;
  return {
    monthKey,
    activeDays,
    doneCount,
    isCurrentMonth: monthKey === monthKeyOf(now),
    growth: computeTreeGrowth(activeDays, doneCount, monthCap(monthKey, now, cfg), cfg),
  };
}

/** 按 YYYY-MM 倒序构建「林子」月份汇总列表（省略无完成记录的空月，往月 cap = 1）。 */
export function buildForestMonths(
  rows: Transaction[],
  now: Date = new Date(),
  cfg: TreeConfig = TREE_CONFIG,
): MonthlyTreeSummary[] {
  const buckets = new Map<string, { days: Set<string>; count: number }>();

  for (const t of filterTreeRows(rows)) {
    const dk = dayKeyOf(historyTimestampOf(t));
    const mk = dk.slice(0, 7);
    let b = buckets.get(mk);
    if (!b) {
      b = { days: new Set<string>(), count: 0 };
      buckets.set(mk, b);
    }
    b.days.add(dk);
    b.count++;
  }

  const curKey = monthKeyOf(now);
  return [...buckets.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([monthKey, { days, count }]) => ({
      monthKey,
      activeDays: days.size,
      doneCount: count,
      isCurrentMonth: monthKey === curKey,
      growth: computeTreeGrowth(days.size, count, monthCap(monthKey, now, cfg), cfg),
    }));
}

export type TreeAmbientScene = "morning" | "noon" | "evening";

export interface TreeAmbientState {
  active: boolean;
  slot: ClockSlot;
}

const AMBIENT_SLOT_LABEL: Record<ClockSlot, string> = {
  morning: "早间",
  noon: "午间",
  evening: "晚间",
  rest: "休息",
};

/** 将四时段钟点映射到三类克制氛围场景（rest 与 evening 共用弯月萤火）。 */
export function ambientSceneOfSlot(slot: ClockSlot): TreeAmbientScene {
  if (slot === "morning") return "morning";
  if (slot === "noon") return "noon";
  return "evening";
}

/** 按指定分界线将本地小时（0–23）归类到 ClockSlot。 */
export function clockSlotOfHour(hour: number, bounds: SlotBounds = getSlotBounds()): ClockSlot {
  if (hour < bounds.morningStart) return "rest";
  if (hour < bounds.noonStart) return "morning";
  if (hour < bounds.eveningStart) return "noon";
  return "evening";
}

/**
 * 判定指定本地日期（YYYY-MM-DD）且处于指定时钟时段（按 slotBounds 分界线）内，
 * 是否存在至少 1 条未删除的已完成记录（普通事务或习惯均可，严守 ADR-0003）。
 * 树体生长口径仍由 filterTreeRows 独立控制，不受本函数影响。
 */
export function hasCompletedInClockSlot(
  rows: Transaction[],
  dayKey: string,
  slot: ClockSlot,
  bounds: SlotBounds = getSlotBounds(),
): boolean {
  return rows.some((t) => {
    if (t.deleted || t.status !== "completed") return false;
    const ts = historyTimestampOf(t);
    if (dayKeyOf(ts) !== dayKey) return false;
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return false;
    return clockSlotOfHour(d.getHours(), bounds) === slot;
  });
}

/** 判定指定本地日期（YYYY-MM-DD）是否存在至少 1 条未删除的已完成习惯记录（保留兼容）。 */
export function hasHabitCompletedOnDay(rows: Transaction[], dayKey: string): boolean {
  return rows.some(
    (t) =>
      !t.deleted &&
      t.status === "completed" &&
      isHabitRecord(t) &&
      dayKeyOf(historyTimestampOf(t)) === dayKey,
  );
}

/**
 * 侧栏与林子共用的原生 tooltip / aria-label 文本：
 * - 传入 TreeAmbientState 时反映当前时段氛围点亮状态（ADR-0003）；
 * - 传入布尔值时保留旧版「今日习惯 ✓」兼容行为；
 * - 往月林子传 false，仅展示月份、活跃天数与件数。
 */
export function formatTreeTooltip(
  summary: MonthlyTreeSummary,
  ambient: boolean | TreeAmbientState = false,
): string {
  const base = `${summary.monthKey} · ${summary.activeDays} 天 · ${summary.doneCount} 件`;
  if (typeof ambient === "boolean") {
    return ambient ? `${base} · 今日习惯 ✓` : base;
  }
  const label = AMBIENT_SLOT_LABEL[ambient.slot];
  return ambient.active ? `${base} · ${label}氛围已点亮` : `${base} · ${label}待点亮`;
}
