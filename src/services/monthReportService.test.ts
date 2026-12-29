import { describe, expect, it } from "vitest";
import type { Transaction } from "../types/transaction";
import {
  buildMonthTreeReport,
  computeLongestStreak,
  medianOf,
} from "./monthReportService";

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
    created_time: new Date(2026, 10, 1, 9).toISOString(),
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

const bounds = { morningStart: 6, noonStart: 13, eveningStart: 18 };

describe("medianOf 与 computeLongestStreak", () => {
  it("正确计算奇偶中位数与空数组", () => {
    expect(medianOf([])).toBe(0);
    expect(medianOf([7])).toBe(7);
    expect(medianOf([1, 9, 3])).toBe(3);
    expect(medianOf([1, 2, 5, 10])).toBe(3.5);
  });

  it("按本地日期键去重计算最长连续活跃天数（支持跨月）", () => {
    expect(computeLongestStreak([])).toBe(0);
    expect(computeLongestStreak(["2026-12-01", "2026-12-01"])).toBe(1);
    expect(
      computeLongestStreak([
        "2026-12-01",
        "2026-12-02",
        "2026-12-04",
        "2026-12-05",
        "2026-12-06",
        "2026-12-07",
      ]),
    ).toBe(4);
    expect(computeLongestStreak(["2026-11-30", "2026-12-01", "2026-12-02"])).toBe(3);
  });
});

describe("buildMonthTreeReport 分类、习惯与环比口径", () => {
  it("按 ADR-0002 防父子双计，独立汇总习惯打卡，分类之和严格等于 treeTotal", () => {
    const next1 = mk({ category: "next_action", completed_time: local(2026, 12, 2, 9) });
    const projParent = mk({ id: 100, category: "project", completed_time: local(2026, 12, 4, 15) });
    const projChild = mk({ id: 101, parent_id: 100, category: "next_action", completed_time: local(2026, 12, 3, 14) });
    const emptyProj = mk({ id: 200, category: "project", completed_time: local(2026, 12, 5, 19) });
    const waiting = mk({ category: "waiting", completed_time: local(2026, 12, 5, 20) });
    const someday = mk({ category: "someday", completed_time: local(2026, 12, 6, 21) });
    const habit1 = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 2, 7) });
    const habit2 = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 3, 7) });
    const deleted = mk({ deleted: true, completed_time: local(2026, 12, 2, 11) });
    const rows = [next1, projParent, projChild, emptyProj, waiting, someday, habit1, habit2, deleted];

    const now = new Date(2026, 11, 10, 12);
    const rep = buildMonthTreeReport(rows, "2026-12", false, now, bounds);

    expect(rep.treeTotal).toBe(5);
    expect(rep.categories).toEqual({
      next: 1,
      project: 2, // projChild + emptyProj（projParent 防双计排除）
      completedProjects: 2, // projParent + emptyProj 仅作说明注脚
      waiting: 1,
      someday: 1,
      other: 0,
    });
    expect(rep.habitCount).toBe(2);
    expect(rep.habitActiveDays).toBe(2);
    expect(rep.heatTotal).toBe(5);
    expect(rep.elapsedDays).toBe(10);

    // 切到含习惯：热力与日均包含习惯，但 treeTotal 与分类不变
    const withHabits = buildMonthTreeReport(rows, "2026-12", true, now, bounds);
    expect(withHabits.treeTotal).toBe(5);
    expect(withHabits.heatTotal).toBe(7);
    expect(withHabits.heatActiveDays).toBe(4); // Dec 2, 3, 5, 6（projParent 在 Dec 4 已防双计排除）
    expect(withHabits.dailyAvgActive).toBeCloseTo(7 / 4, 6);
  });

  it("当月环比采用同期对比（1..今天号数），prevCount=0 时 pct 为 null", () => {
    const novEarly = mk({ completed_time: local(2026, 11, 5, 10) });
    const novLate = mk({ completed_time: local(2026, 11, 25, 10) }); // 晚于今天号数 10，不计入同期
    const dec1 = mk({ completed_time: local(2026, 12, 2, 10) });
    const dec2 = mk({ completed_time: local(2026, 12, 4, 10) });
    const now = new Date(2026, 11, 10, 12);

    const cur = buildMonthTreeReport([novEarly, novLate, dec1, dec2], "2026-12", false, now, bounds);
    expect(cur.mom).toEqual({
      prevMonthKey: "2026-11",
      prevCount: 1,
      currentCount: 2,
      diff: 1,
      pct: 100,
      isSamePeriod: true,
    });

    const past = buildMonthTreeReport([novEarly, novLate, dec1, dec2], "2026-11", false, now, bounds);
    expect(past.mom).toEqual({
      prevMonthKey: "2026-10",
      prevCount: 0,
      currentCount: 2,
      diff: 2,
      pct: null,
      isSamePeriod: false,
    });
  });

  it("正确聚合小时桶、四时段占比、峰值日与星期分布", () => {
    const rows = [
      mk({ completed_time: local(2026, 12, 1, 2, 30) }), // 周二 休息
      mk({ completed_time: local(2026, 12, 2, 9, 10) }), // 周三 早
      mk({ completed_time: local(2026, 12, 2, 19, 10) }), // 周三 晚
      mk({ completed_time: local(2026, 12, 2, 19, 45) }), // 周三 晚（同小时 2 件）
      mk({ completed_time: local(2026, 12, 3, 19, 20) }), // 周四 晚（次日同小时 1 件）
    ];
    const now = new Date(2026, 11, 10, 12);
    const rep = buildMonthTreeReport(rows, "2026-12", false, now, bounds);

    expect(rep.peakDay).toEqual({ dayKey: "2026-12-02", label: "12/2", count: 3 });
    expect(rep.longestStreak).toBe(3);
    expect(rep.dailyMedianActive).toBe(1);
    expect(rep.peakSlot?.slot).toBe("evening");
    expect(rep.peakSlot?.count).toBe(3);
    expect(rep.peakSlot?.pct).toBe(60);
    expect(rep.peakWeekday).toEqual({ label: "周三", count: 3 });

    const h19 = rep.hourBins.find((b) => b.startHour === 19)!;
    expect(h19.count).toBe(3);
    expect(h19.activeDays).toBe(2);
    expect(h19.activeDayAvg).toBeCloseTo(1, 6);
    expect(h19.medianActiveDay).toBe(1.5);
  });
});
