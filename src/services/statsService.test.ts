import { describe, it, expect } from "vitest";
import type { Transaction } from "../types/transaction";
import {
  allTimeCompletionStats,
  allTimeConversionStats,
  bucketByDay,
  buildHourCells,
  buildMonthGrid,
  cleanupStats,
  completionSummary,
  conversionStats,
  dayKeyOf,
  earliestDataMonth,
  heatLevel,
  mergeRows,
  startOfWeek,
} from "./statsService";

let seq = 1;
function mk(over: Partial<Transaction> = {}): Transaction {
  return {
    id: seq++,
    title: "t",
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

const local = (y: number, m: number, d: number, h = 0, mi = 0) =>
  new Date(y, m - 1, d, h, mi).toISOString();

const BOUNDS = { morningStart: 6, noonStart: 13, eveningStart: 18 };

describe("heatLevel 固定四档", () => {
  it("0 / 1 / 2–3 / 4–6 / 7+", () => {
    expect([0, 1, 2, 3, 4, 6, 7, 30].map(heatLevel)).toEqual([0, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("bucketByDay 按本地日期而非 UTC 日期归类", () => {
  it("本地 23:30 完成，UTC 可能已是次日，仍记在本地当天", () => {
    const t = mk({ completed_time: local(2026, 12, 10, 23, 30) });
    const m = bucketByDay([t], true);
    expect([...m.keys()]).toEqual(["2026-12-10"]);
  });

  it("补做记在实际完成日（周三漏了、周四补做 → 周四）", () => {
    const t = mk({ completed_time: local(2026, 12, 10, 9) });
    expect(bucketByDay([t], true).has("2026-12-10")).toBe(true);
    expect(bucketByDay([t], true).has("2026-12-09")).toBe(false);
  });

  it("包含习惯开关：默认排除 repeat_rule 的打卡记录", () => {
    const habit = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 10, 9) });
    const normal = mk({ completed_time: local(2026, 12, 10, 10) });
    expect(bucketByDay([habit, normal], false).get("2026-12-10")).toHaveLength(1);
    expect(bucketByDay([habit, normal], true).get("2026-12-10")).toHaveLength(2);
  });

  it("忽略未完成与已删除，组内按完成时间升序", () => {
    const late = mk({ title: "晚", completed_time: local(2026, 12, 10, 20) });
    const early = mk({ title: "早", completed_time: local(2026, 12, 10, 8) });
    const active = mk({ status: "active" });
    const del = mk({ deleted: true, completed_time: local(2026, 12, 10, 9) });
    const list = bucketByDay([late, early, active, del], true).get("2026-12-10")!;
    expect(list.map((t) => t.title)).toEqual(["早", "晚"]);
  });
});

describe("buildHourCells 休息合并格", () => {
  it("默认分界得到 1 个休息格 + 18 个小时格", () => {
    const cells = buildHourCells([], BOUNDS);
    expect(cells).toHaveLength(19);
    expect(cells[0]).toMatchObject({ isRest: true, startHour: 0, endHour: 6 });
    expect(cells[1].startHour).toBe(6);
    expect(cells[18].startHour).toBe(23);
  });

  it("凌晨完成落进休息格，其余按钟点落格", () => {
    const night = mk({ completed_time: local(2026, 12, 10, 2, 10) });
    const nine = mk({ completed_time: local(2026, 12, 10, 9, 5) });
    const cells = buildHourCells([night, nine], BOUNDS);
    expect(cells[0].items).toEqual([night]);
    expect(cells.find((c) => c.startHour === 9)!.items).toEqual([nine]);
  });

  it("分界随设置变化", () => {
    expect(buildHourCells([], { morningStart: 8, noonStart: 13, eveningStart: 18 })).toHaveLength(17);
  });
});

describe("buildMonthGrid 周一起点", () => {
  it("2026-12-01 是周二 → 前置 1 个空格", () => {
    const g = buildMonthGrid(2026, 11);
    expect(g.slice(0, 2)).toEqual([null, { dayKey: "2026-12-01", day: 1 }]);
    expect(g.filter(Boolean)).toHaveLength(31);
  });

  it("周日开头的月份前置 6 个空格", () => {
    // 2026-11-01 是周日
    expect(buildMonthGrid(2026, 10).slice(0, 6).every((c) => c === null)).toBe(true);
    expect(buildMonthGrid(2026, 10)[6]).toEqual({ dayKey: "2026-11-01", day: 1 });
  });
});

describe("earliestDataMonth", () => {
  it("返回最早有数据的月份；无数据为 null", () => {
    const a = mk({ completed_time: local(2026, 3, 5, 9) });
    const b = mk({ completed_time: local(2026, 12, 5, 9) });
    expect(earliestDataMonth(bucketByDay([b, a], true))).toEqual({ year: 2026, month0: 2 });
    expect(earliestDataMonth(new Map())).toBeNull();
  });
});

describe("startOfWeek", () => {
  it("周日算上一周的最后一天", () => {
    expect(dayKeyOf(startOfWeek(new Date(2026, 11, 13)))).toBe("2026-12-07"); // 周日
    expect(dayKeyOf(startOfWeek(new Date(2026, 11, 14)))).toBe("2026-12-14"); // 周一
  });
});

describe("conversionStats", () => {
  const now = new Date(2026, 11, 16, 12); // 周三
  it("统计本周/本月转出数、平均天数与去向，子任务归 project", () => {
    const a = mk({
      status: "active",
      category: "waiting",
      created_time: local(2026, 12, 14, 9),
      converted_at: local(2026, 12, 15, 9), // 躺 1 天
    });
    const b = mk({
      status: "active",
      category: "next_action",
      created_time: local(2026, 12, 12, 9),
      converted_at: local(2026, 12, 16, 9), // 躺 4 天
    });
    const c = mk({
      status: "active",
      category: "next_action",
      parent_id: 99,
      created_time: local(2026, 12, 2, 9),
      converted_at: local(2026, 12, 3, 9), // 本月、不在本周
    });
    const s = conversionStats([a, b, c], now);
    expect(s.week.converted).toBe(2);
    expect(s.week.avgDays).toBeCloseTo(2.5, 5);
    expect(s.week.destinations).toEqual({ next: 1, project: 0, waiting: 1, someday: 0 });
    expect(s.month.converted).toBe(3);
    expect(s.month.destinations.project).toBe(1);
  });

  it("converted_at 为 null 的老数据完全不参与", () => {
    const old = mk({ status: "active", created_time: local(2026, 12, 14, 9), updated_time: local(2026, 12, 15, 9) });
    const s = conversionStats([old], now);
    expect(s.week.converted).toBe(0);
    expect(s.week.avgDays).toBeNull();
    expect(s.week.rate).toBeNull();
  });

  it("转化率 = 本期收集已转出 ÷ (已转出 + 仍在 Inbox)，直接新建的事务不进分母", () => {
    const done = mk({ status: "active", created_time: local(2026, 12, 15, 9), converted_at: local(2026, 12, 16, 9) });
    const still = mk({ status: "inbox", category: null, created_time: local(2026, 12, 15, 10) });
    const direct = mk({ status: "active", created_time: local(2026, 12, 15, 11) });
    const s = conversionStats([done, still, direct], now);
    expect(s.week.rate).toBeCloseTo(0.5, 5);
  });

  it("上周收集、本周才转出：算本周转出，但不计入本周转化率分母", () => {
    const t = mk({ status: "active", created_time: local(2026, 12, 8, 9), converted_at: local(2026, 12, 15, 9) });
    const s = conversionStats([t], now);
    expect(s.week.converted).toBe(1);
    expect(s.week.rate).toBeNull();
  });
});

describe("cleanupStats", () => {
  const now = new Date(2026, 11, 16, 12);
  it("最久 Inbox / Waiting / Someday 按 created_time 取最早；只看未完成顶层条目，且 top* 最多返回前 4 项", () => {
    const w1 = mk({ title: "等1", status: "active", category: "waiting", created_time: local(2026, 11, 29, 12) });
    const w2 = mk({ title: "等2", status: "active", category: "waiting", created_time: local(2026, 12, 10, 12) });
    const w3 = mk({ title: "等3", status: "active", category: "waiting", created_time: local(2026, 12, 12, 12) });
    const w4 = mk({ title: "等4", status: "active", category: "waiting", created_time: local(2026, 12, 13, 12) });
    const w5 = mk({ title: "等5", status: "active", category: "waiting", created_time: local(2026, 12, 14, 12) });
    const wDone = mk({ title: "已完成的等待", status: "completed", category: "waiting", created_time: local(2026, 1, 1, 12) });
    const s1 = mk({ title: "学水彩", status: "active", category: "someday", created_time: local(2026, 8, 26, 12) });
    const i1 = mk({ title: "想想显示器", status: "inbox", category: null, created_time: local(2026, 12, 11, 12) });
    const r = cleanupStats([w1, w2, w3, w4, w5, wDone, s1, i1], true, now);
    expect(r.oldestWaiting).toEqual({ title: "等1", days: 17 });
    expect(r.topWaiting).toEqual([
      { title: "等1", days: 17 },
      { title: "等2", days: 6 },
      { title: "等3", days: 4 },
      { title: "等4", days: 3 },
    ]);
    expect(r.oldestSomeday?.title).toBe("学水彩");
    expect(r.topSomeday).toHaveLength(1);
    expect(r.oldestInbox).toEqual({ title: "想想显示器", days: 5 });
    expect(r.topInbox).toEqual([{ title: "想想显示器", days: 5 }]);
  });

  it("没有对应数据时返回 null / 空数组；已完成总数跟随习惯开关", () => {
    const habit = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 1, 9) });
    const norm = mk({ completed_time: local(2026, 12, 1, 10) });
    const r = cleanupStats([habit, norm], false, now);
    expect(r.completedTotal).toBe(1);
    expect(r.oldestWaiting).toBeNull();
    expect(r.topWaiting).toEqual([]);
    expect(cleanupStats([habit, norm], true, now).completedTotal).toBe(2);
  });
});

describe("allTimeCompletionStats 与 allTimeConversionStats", () => {
  it("累计完成概况防父子双计并按习惯开关计算 displayTotal；累计转化汇总全部历史", () => {
    const pParent = mk({ id: 500, category: "project", completed_time: local(2026, 11, 5, 10) });
    const pChild = mk({
      id: 501,
      parent_id: 500,
      category: "next_action",
      created_time: local(2026, 10, 1, 10),
      converted_at: local(2026, 10, 2, 10),
      completed_time: local(2026, 11, 4, 10),
    });
    const next1 = mk({
      category: "next_action",
      created_time: local(2026, 12, 1, 10),
      converted_at: local(2026, 12, 3, 10),
      completed_time: local(2026, 12, 4, 10),
    });
    const inbox1 = mk({ status: "inbox", category: null, created_time: local(2026, 12, 5, 10) });
    const habit1 = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 4, 7) });
    const rows = [pParent, pChild, next1, inbox1, habit1];

    const noHabit = allTimeCompletionStats(rows, false);
    expect(noHabit.treeTotal).toBe(2);
    expect(noHabit.displayTotal).toBe(2);
    expect(noHabit.project).toBe(1);
    expect(noHabit.completedProjects).toBe(1);
    expect(noHabit.next).toBe(1);
    expect(noHabit.habitCount).toBe(1);
    expect(noHabit.activeMonths).toBe(2);

    const withHabit = allTimeCompletionStats(rows, true);
    expect(withHabit.displayTotal).toBe(3);

    const conv = allTimeConversionStats(rows);
    expect(conv.converted).toBe(2);
    expect(conv.avgDays).toBeCloseTo(1.5, 6);
    expect(conv.rate).toBeCloseTo(2 / 3, 6);
    expect(conv.destinations).toEqual({ next: 1, project: 1, waiting: 0, someday: 0 });
  });
});

describe("mergeRows", () => {
  it("按 id 去重，后者覆盖前者", () => {
    const a = mk({ id: 1000, title: "旧" });
    const b = { ...a, title: "新" };
    expect(mergeRows([a], [b])).toHaveLength(1);
    expect(mergeRows([a], [b])[0].title).toBe("新");
  });
});

describe("completionSummary 今日 / 本周 / 本月完成数", () => {
  const now = new Date(2026, 11, 16, 15, 0); // 周三
  it("分别统计今日、本周、本月并受包含习惯开关控制", () => {
    const todayTx = mk({ completed_time: local(2026, 12, 16, 10) });
    const weekTx = mk({ completed_time: local(2026, 12, 14, 10) }); // 本周一
    const monthTx = mk({ completed_time: local(2026, 12, 2, 10) }); // 本月初
    const habitToday = mk({ repeat_rule: "daily", completed_time: local(2026, 12, 16, 9) });
    const rows = [todayTx, weekTx, monthTx, habitToday];
    expect(completionSummary(rows, false, now)).toEqual({ today: 1, week: 2, month: 3 });
    expect(completionSummary(rows, true, now)).toEqual({ today: 2, week: 3, month: 4 });
  });
});
