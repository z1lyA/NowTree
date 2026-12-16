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
    expect(p.streak).toBe(1);
    expect(p.unit).toBe("周");
  });

  it("次数型与每日跳过今日：每周N次推到明天且不减目标；每日跳过不断连击也不虚增天数", () => {
    const wc = parseRepeatRule("weekly_count:3")!;
    expect(computeNextDueAfterSkip(wc, new Date(2026, 11, 9, 10, 0, 0))).toBe("2026-12-10");

    const dailyHabit = mkHabit({
      created_time: "2026-12-01T00:00:00.000Z",
      repeat_rule: "daily",
      repeat_skips: JSON.stringify(["2026-12-08"]),
    });
    const history = [
      mkDone(10, 1, "2026-12-06"),
      mkDone(11, 1, "2026-12-07"),
      mkDone(12, 1, "2026-12-09"),
    ];
    const p = computeHabitProgress(dailyHabit, history, new Date(2026, 11, 9, 10, 0, 0));
    expect(p.streak).toBe(3);
    expect(p.unit).toBe("天");
  });

  it("大于 7 次用细条模式", () => {
    const habit = mkHabit({ repeat_rule: "monthly_count:20" });
    const history = [mkDone(10, 1, "2026-12-01"), mkDone(11, 1, "2026-12-02")];
    const p = computeHabitProgress(habit, history, new Date(2026, 11, 9, 10, 0, 0));
    expect(p.displayMode).toBe("bar");
    expect(p.target).toBe(20);
    expect(p.done).toBe(2);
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
