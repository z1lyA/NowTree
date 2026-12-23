import { describe, it, expect } from "vitest";
import type { Transaction } from "../types/transaction";
import {
  TREE_CONFIG,
  buildForestMonths,
  computeTreeGrowth,
  filterTreeRows,
  formatTreeTooltip,
  hasHabitCompletedOnDay,
  monthCap,
  summarizeMonthTree,
} from "./treeService";

let seq = 1;
function mk(over: Partial<Transaction> = {}): Transaction {
  return {
    id: seq++,
    title: "task",
    note: null,
    category: "next_action",
    status: "completed",
    deadline_type: "none",
    deadline_date: null,
    priority: 1,
    created_time: new Date(2026, 11, 1, 9).toISOString(),
    completed_time: null,
    updated_time: null,
    parent_id: null,
    show_in_next: false,
    wait_auto_next: false,
    deleted: false,
    order_index: null,
    reminder_time: null,
    reminder_done: 0,
    time_slot: "none",
    sync_id: null,
    deleted_at: null,
    archived_at: null,
    repeat_rule: null,
    next_due_date: null,
    repeat_skips: null,
    next_order_index: null,
    converted_at: null,
    ...over,
  };
}

const local = (y: number, m: number, d: number, h = 10, mi = 0) =>
  new Date(y, m - 1, d, h, mi).toISOString();

describe("filterTreeRows 口径过滤", () => {
  it("排除已删除、未完成与习惯打卡记录（含旧 category=habit）", () => {
    const ok = mk({ completed_time: local(2026, 12, 5) });
    const del = mk({ deleted: true, completed_time: local(2026, 12, 5) });
    const act = mk({ status: "active", completed_time: local(2026, 12, 5) });
    const habit = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 5) });
    const legacyHabit = mk({
      category: "habit" as unknown as Transaction["category"],
      completed_time: local(2026, 12, 5),
    });

    expect(filterTreeRows([ok, del, act, habit, legacyHabit]).map((t) => t.id)).toEqual([ok.id]);
  });

  it("排除存在未删子任务的父 Project 行防双计，保留未归档已完成子任务", () => {
    const parent = mk({ id: 100, category: "project", status: "completed", completed_time: local(2026, 12, 8) });
    const kidDone = mk({
      id: 101,
      parent_id: 100,
      category: "next_action",
      status: "completed",
      archived_at: null, // 进行中项目：尚未归档也要立刻计入
      completed_time: local(2026, 12, 7),
    });
    const kidActive = mk({
      id: 102,
      parent_id: 100,
      category: "next_action",
      status: "active",
    });

    // 空项目（无子任务）若已完成仍计入
    const emptyProj = mk({ id: 200, category: "project", status: "completed", completed_time: local(2026, 12, 9) });

    // 子任务全部已删除时，父 Project 不再视为有未删子任务
    const delKidProj = mk({ id: 300, category: "project", status: "completed", completed_time: local(2026, 12, 9) });
    const delKid = mk({ id: 301, parent_id: 300, deleted: true, status: "completed", completed_time: local(2026, 12, 9) });

    const ids = filterTreeRows([parent, kidDone, kidActive, emptyProj, delKidProj, delKid]).map((t) => t.id);
    expect(ids).toEqual([101, 200, 300]);
  });
});

describe("跨零点本地日期归类", () => {
  it("本地 23:45 与次日 00:15 分别落入两天，不按 UTC 错位", () => {
    const lateNight = mk({ completed_time: local(2026, 11, 30, 23, 45) });
    const earlyNext = mk({ completed_time: local(2026, 12, 1, 0, 15) });
    const now = new Date(2026, 11, 10, 12);

    const nov = summarizeMonthTree([lateNight, earlyNext], "2026-11", now);
    const dec = summarizeMonthTree([lateNight, earlyNext], "2026-12", now);

    expect(nov.activeDays).toBe(1);
    expect(nov.doneCount).toBe(1);
    expect(dec.activeDays).toBe(1);
    expect(dec.doneCount).toBe(1);
  });

  it("completed_time 缺失时依次回退 updated_time / created_time", () => {
    const r1 = mk({ completed_time: null, updated_time: local(2026, 12, 3, 18), created_time: local(2026, 11, 1) });
    const r2 = mk({ completed_time: null, updated_time: null, created_time: local(2026, 12, 4, 8) });

    const summary = summarizeMonthTree([r1, r2], "2026-12", new Date(2026, 11, 10));
    expect(summary.activeDays).toBe(2);
    expect(summary.doneCount).toBe(2);
  });
});

describe("cap / height / leaf / bloom 生长公式", () => {
  it("月初第 1 天 cap 保底 0.06，并封顶树高", () => {
    const day1 = new Date(2026, 11, 1, 9); // 12 月共 31 天，1/31 ≈ 0.032 < 0.06
    expect(monthCap("2026-12", day1)).toBeCloseTo(TREE_CONFIG.minCap, 6);

    const g = computeTreeGrowth(24, 15, monthCap("2026-12", day1));
    expect(g.cap).toBeCloseTo(0.06, 6);
    expect(g.height).toBeCloseTo(0.06, 6);
    expect(g.leaf).toBeCloseTo(0.15, 6);
    expect(g.bloom).toBe(0);
    expect(g.stage).toBe("sprout");
  });

  it("满叶封顶：118 件（> FULLI=100）时 leaf 严格为 1", () => {
    const g = computeTreeGrowth(24, 118, 1);
    expect(g.height).toBe(1);
    expect(g.leaf).toBe(1);
    expect(g.bloom).toBe(1);
    expect(g.stage).toBe("bloom");
  });

  it("bloom 门槛为 0.65：低于 0.65 为 0，高于 0.65 线性爬升", () => {
    const below = computeTreeGrowth(15, 50, 0.649);
    expect(below.bloom).toBe(0);
    expect(below.stage).toBe("leaf");

    const atThreshold = computeTreeGrowth(24, 50, 0.65);
    expect(atThreshold.bloom).toBe(0);

    const mid = computeTreeGrowth(24, 97, 0.825);
    expect(mid.bloom).toBeCloseTo(0.5, 6);
    expect(mid.stage).toBe("bloom");
  });

  it("按实测 2026-12（第 22 日，21 天 / 97 件）校准：已过 bloom 门槛且未满叶", () => {
    const now = new Date(2026, 11, 22, 12);
    const cap = monthCap("2026-12", now); // 22/31 ≈ 0.7097
    const g = computeTreeGrowth(21, 97, cap);
    expect(g.height).toBeCloseTo(22 / 31, 6);
    expect(g.leaf).toBeCloseTo(0.97, 6);
    expect(g.bloom).toBeGreaterThan(0);
    expect(g.stage).toBe("bloom");
  });
});

describe("buildForestMonths 往月与空月规则", () => {
  it("往月固定 cap = 1，倒序排列，并省略无记录空月", () => {
    const oct = mk({ completed_time: local(2026, 9, 15, 10) });
    // 跳过 2026-10（空月）
    const novRows = Array.from({ length: 24 }, (_, i) =>
      mk({ completed_time: local(2026, 11, i + 1, 10) }),
    );
    const dec = mk({ completed_time: local(2026, 12, 1, 10) });

    // 假设现在是 2026-12-01（当月 cap = 0.06）
    const now = new Date(2026, 11, 1, 12);
    const forest = buildForestMonths([oct, ...novRows, dec], now);

    expect(forest.map((m) => m.monthKey)).toEqual(["2026-12", "2026-11", "2026-09"]);
    expect(forest[0].isCurrentMonth).toBe(true);
    expect(forest[0].growth.cap).toBeCloseTo(0.06, 6);

    // 往月不受今天是 1 号影响，cap 固定为 1
    expect(forest[1].isCurrentMonth).toBe(false);
    expect(forest[1].growth.cap).toBe(1);
    expect(forest[1].growth.height).toBe(1);
    expect(forest[1].growth.bloom).toBe(1);

    expect(forest[2].isCurrentMonth).toBe(false);
    expect(forest[2].growth.cap).toBe(1);
    expect(forest[2].activeDays).toBe(1);
    expect(formatTreeTooltip(forest[2])).toBe("2026-09 · 1 天 · 1 件");
  });

  it("仅有习惯打卡记录的月份在林子中被省略，不受「包含习惯」口径影响", () => {
    const habitOnlyOct = mk({ repeat_rule: "daily", completed_time: local(2026, 10, 12, 9) });
    const taskNov = mk({ completed_time: local(2026, 11, 15, 10) });
    const now = new Date(2026, 11, 22, 12);

    const forest = buildForestMonths([habitOnlyOct, taskNov], now);
    expect(forest.map((m) => m.monthKey)).toEqual(["2026-11"]);
  });

  it("空记录返回空数组，单月查询返回零状态嫩芽", () => {
    const now = new Date(2026, 11, 15, 12);
    expect(buildForestMonths([], now)).toEqual([]);
    const empty = summarizeMonthTree([], "2026-12", now);
    expect(empty.activeDays).toBe(0);
    expect(empty.doneCount).toBe(0);
    expect(empty.growth.height).toBe(0);
    expect(empty.growth.leaf).toBe(0);
    expect(empty.growth.stage).toBe("sprout");
  });
});

describe("hasHabitCompletedOnDay 与 tooltip 氛围层提示", () => {
  it("仅匹配指定本地日期、未删除且已完成的习惯记录", () => {
    const normalDone = mk({ status: "completed", completed_time: local(2026, 12, 22, 9) });
    const activeHabit = mk({ status: "active", repeat_rule: "daily", completed_time: local(2026, 12, 22, 9) });
    const deletedHabit = mk({ deleted: true, status: "completed", repeat_rule: "daily", completed_time: local(2026, 12, 22, 9) });
    const validHabit = mk({ status: "completed", repeat_rule: "daily", completed_time: local(2026, 12, 22, 10) });
    const legacyHabit = mk({
      status: "completed",
      category: "habit" as unknown as Transaction["category"],
      completed_time: local(2026, 12, 20, 8),
    });

    expect(hasHabitCompletedOnDay([], "2026-12-22")).toBe(false);
    expect(hasHabitCompletedOnDay([normalDone, activeHabit, deletedHabit], "2026-12-22")).toBe(false);
    expect(hasHabitCompletedOnDay([normalDone, activeHabit, deletedHabit, validHabit], "2026-12-22")).toBe(true);
    expect(hasHabitCompletedOnDay([legacyHabit], "2026-12-20")).toBe(true);
    expect(hasHabitCompletedOnDay([legacyHabit], "2026-12-21")).toBe(false);
  });

  it("跨零点按本地日期归属，completed_time 缺失时按既有规则回退", () => {
    const lateNight = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 21, 23, 55) });
    const earlyNext = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 22, 0, 5) });
    const fallbackUpdated = mk({
      repeat_rule: "daily",
      completed_time: null,
      updated_time: local(2026, 12, 23, 7, 30),
      created_time: local(2026, 12, 1, 9),
    });

    expect(hasHabitCompletedOnDay([lateNight], "2026-12-21")).toBe(true);
    expect(hasHabitCompletedOnDay([lateNight], "2026-12-22")).toBe(false);
    expect(hasHabitCompletedOnDay([earlyNext], "2026-12-21")).toBe(false);
    expect(hasHabitCompletedOnDay([earlyNext], "2026-12-22")).toBe(true);
    expect(hasHabitCompletedOnDay([fallbackUpdated], "2026-12-23")).toBe(true);
    expect(hasHabitCompletedOnDay([fallbackUpdated], "2026-12-01")).toBe(false);
  });

  it("formatTreeTooltip 仅在今日有习惯打卡时末尾补 `· 今日习惯 ✓`", () => {
    const s = summarizeMonthTree(
      [mk({ completed_time: local(2026, 12, 22, 10) })],
      "2026-12",
      new Date(2026, 11, 22, 12),
    );
    expect(formatTreeTooltip(s)).toBe("2026-12 · 1 天 · 1 件");
    expect(formatTreeTooltip(s, false)).toBe("2026-12 · 1 天 · 1 件");
    expect(formatTreeTooltip(s, true)).toBe("2026-12 · 1 天 · 1 件 · 今日习惯 ✓");
  });
});
