import { describe, it, expect } from "vitest";
import type { Transaction } from "../types/transaction";
import {
  computeHabitProgress,
  computeNextDueAfterComplete,
  computeNextDueAfterSkip,
  formatRepeatLabel,
  formatRepeatRule,
  isHabitDueToday,
  parseRepeatRule,
  recentDaysForHabit,
} from "./habitService";

function mkHabit(over: Partial<Transaction> = {}): Transaction {
  return {
    id: 1,
    title: "健身",
    note: null,
    category: "next_action",
    status: "active",
    deadline_type: "none",
    deadline_date: null,
    priority: 1,
    created_time: "2026-11-01T00:00:00.000Z",
    completed_time: null,
    updated_time: null,
    parent_id: null,
    show_in_next: false,
    wait_auto_next: false,
    deleted: false,
    order_index: null,
    reminder_time: null,
    reminder_done: 0,
    time_slot: "evening",
    sync_id: null,
    deleted_at: null,
    archived_at: null,
    repeat_rule: "weekly_count:3@evening",
    next_due_date: null,
    repeat_skips: null,
    next_order_index: null,
    converted_at: null,
    ...over,
  };
}

function mkDone(id: number, parentId: number, ymd: string): Transaction {
  return mkHabit({
    id,
    parent_id: parentId,
    status: "completed",
    completed_time: `${ymd}T10:00:00`,
    archived_at: `${ymd}T10:00:00`,
  });
}

describe("habitService repeat_rule 解析与序列化", () => {
  it("支持 5 种规则及默认时段后缀", () => {
    for (const raw of [
      "daily",
      "daily@morning",
      "weekly_count:3@evening",
      "monthly_count:20@noon",
      "weekly_days:1,3,5",
      "monthly_days:1,15@morning",
    ]) {
      const parsed = parseRepeatRule(raw);
      expect(parsed).not.toBeNull();
      expect(formatRepeatRule(parsed!)).toBe(raw);
    }
    expect(parseRepeatRule("")).toBeNull();
    expect(parseRepeatRule("weekly_count:9")).toBeNull();
    expect(parseRepeatRule("weekly_days:0,8")).toBeNull();
  });

  it("生成简洁中文标签", () => {
    expect(formatRepeatLabel(parseRepeatRule("daily")!)).toBe("每天");
    expect(formatRepeatLabel(parseRepeatRule("weekly_count:3")!)).toBe("每周 3 次");
    expect(formatRepeatLabel(parseRepeatRule("weekly_days:1,3,5")!)).toBe("每周一、三、五");
    expect(formatRepeatLabel(parseRepeatRule("monthly_days:1,15")!)).toBe("每月 1、15 号");
  });
});

describe("habitService 惰性进度、隐身与连续达标", () => {
  it("次数型：未满周期推到明天，满周期推到下周一", () => {
    const habit = mkHabit({ repeat_rule: "weekly_count:3@evening" });
    // 2026-12-09 是周三
    const now = new Date(2026, 11, 9, 10, 0, 0);
    const done1 = [mkDone(10, 1, "2026-12-09")];
    expect(computeNextDueAfterComplete(habit, done1, now)).toBe("2026-12-10");

    const done3 = [
      mkDone(10, 1, "2026-12-07"),
      mkDone(11, 1, "2026-12-08"),
      mkDone(12, 1, "2026-12-09"),
    ];
    expect(computeNextDueAfterComplete(habit, done3, now)).toBe("2026-12-14");
  });

  it("日历型：跳过推进到下一个指定日且不断连击", () => {
    const habit = mkHabit({
      created_time: "2026-11-20T00:00:00.000Z",
      repeat_rule: "weekly_days:1,3,5",
      repeat_skips: JSON.stringify(["2026-12-09"]),
    });
    const rule = parseRepeatRule(habit.repeat_rule)!;
    // 周三跳过 → 周五 2026-12-11
    expect(computeNextDueAfterSkip(rule, new Date(2026, 11, 9, 10, 0, 0))).toBe("2026-12-11");

    const history = [
      mkDone(10, 1, "2026-11-30"),
      mkDone(11, 1, "2026-12-02"),
      mkDone(12, 1, "2026-12-04"),
      mkDone(13, 1, "2026-12-07"),
    ];
    const p = computeHabitProgress(habit, history, new Date(2026, 11, 9, 10, 0, 0));
    expect(p.displayMode).toBe("dots");
    // 跳过日不点亮为完成绿点，只点亮实际完成日
    expect(p.dots).toEqual([true, false, false]);
    // 11-30/12-02/12-04 完整达标 1 周；本周仅周一完成、周三跳过、周五未到 → 暂为 1 周
    expect(p.total).toBe(1);
    expect(p.unit).toBe("周");
  });

  it("周次数型与月次数型：按周期达标累计，中间漏周/漏月不归零", () => {
    const wcHabit = mkHabit({ repeat_rule: "weekly_count:2" });
    const wcHistory = [
      // 第 1 周（11-16..11-22）：达标（2 次）
      mkDone(20, 1, "2026-11-16"),
      mkDone(21, 1, "2026-11-19"),
      // 第 2 周（11-23..11-29）：未达标（1 次）——不归零
      mkDone(22, 1, "2026-11-24"),
      // 第 3 周（11-30..12-06）：达标（2 次）
      mkDone(23, 1, "2026-12-01"),
      mkDone(24, 1, "2026-12-03"),
    ];
    const pw = computeHabitProgress(wcHabit, wcHistory, new Date(2026, 11, 9, 10, 0, 0));
    expect(pw.total).toBe(2);
    expect(pw.unit).toBe("周");

    const mcHabit = mkHabit({ repeat_rule: "monthly_count:2" });
    const mcHistory = [
      // 9 月达标
      mkDone(30, 1, "2026-09-02"),
      mkDone(31, 1, "2026-09-18"),
      // 10 月未达标（仅 1 次）——不归零
      mkDone(32, 1, "2026-10-05"),
      // 11 月达标
      mkDone(33, 1, "2026-11-03"),
      mkDone(34, 1, "2026-11-20"),
    ];
    const pm = computeHabitProgress(mcHabit, mcHistory, new Date(2026, 11, 9, 10, 0, 0));
    expect(pm.total).toBe(2);
    expect(pm.unit).toBe("月");
  });

  it("次数型与每日累计：漏做或跳过均不归零，daily 按去重天数计且支持近 7 天列表", () => {
    const wc = parseRepeatRule("weekly_count:3")!;
    expect(computeNextDueAfterSkip(wc, new Date(2026, 11, 9, 10, 0, 0))).toBe("2026-12-10");

    const dailyHabit = mkHabit({
      created_time: "2026-12-01T00:00:00.000Z",
      repeat_rule: "daily",
      repeat_skips: JSON.stringify(["2026-12-08"]),
    });
    const history = [
      mkDone(10, 1, "2026-12-04"),
      // 故意跳过/漏掉 12-05，累计不归零
      mkDone(11, 1, "2026-12-06"),
      mkDone(12, 1, "2026-12-07"),
      mkDone(13, 1, "2026-12-09"),
      mkDone(14, 1, "2026-12-09"), // 同日重复不双计天数
    ];
    const p = computeHabitProgress(dailyHabit, history, new Date(2026, 11, 9, 10, 0, 0));
    expect(p.total).toBe(4);
    expect(p.unit).toBe("天");

    const days = recentDaysForHabit(dailyHabit, history, "2026-12-09", 7);
    expect(days.map((d) => d.date)).toEqual([
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ]);
    expect(days.map((d) => d.done)).toEqual([false, true, false, true, true, false, true]);
    expect(days[5].skipped).toBe(true);
    expect(days[6].isToday).toBe(true);
  });

  it("大于 7 次用细条模式", () => {
    const habit = mkHabit({ repeat_rule: "monthly_count:20" });
    const history = [mkDone(10, 1, "2026-12-01"), mkDone(11, 1, "2026-12-02")];
    const p = computeHabitProgress(habit, history, new Date(2026, 11, 9, 10, 0, 0));
    expect(p.displayMode).toBe("bar");
    expect(p.target).toBe(20);
    expect(p.done).toBe(2);
    expect(p.total).toBe(0);
    expect(p.unit).toBe("月");
  });

  it("隐身判断：next_due_date 大于今天返回 false；日历型跨天未做自动隐身", () => {
    const h = mkHabit({ next_due_date: "2026-12-10" });
    expect(isHabitDueToday(h, "2026-12-09")).toBe(false);
    expect(isHabitDueToday(h, "2026-12-10")).toBe(true);

    // 周日（2026-12-13）设置的每周日习惯，周日未做，到周一（2026-12-14）自动隐身
    const sundayHabit = mkHabit({
      repeat_rule: "weekly_days:7",
      next_due_date: "2026-12-13",
    });
    expect(isHabitDueToday(sundayHabit, "2026-12-13")).toBe(true);
    expect(isHabitDueToday(sundayHabit, "2026-12-14")).toBe(false);
    expect(isHabitDueToday(sundayHabit, "2026-12-20")).toBe(true);
  });
});
