import { describe, it, expect } from "vitest";
import {
  availableUnitModes,
  breakdownCalendarSpan,
  clampedYmd,
  computeCycleProgress,
  computeGroupReorderUpdates,
  countdownReminderKey,
  defaultUnitMode,
  describeCountdown,
  diffCalendarDays,
  evaluateCountdownReminder,
  formatDisplayParts,
  formatRemindBadgeLabel,
  getDueCountdownReminders,
  getNextCountdownWakeMs,
  inferCountdownMode,
  isValidRemindDaysBefore,
  isValidRemindTime,
  isValidYmd,
  nextOccurrenceDate,
  shouldResetCountdownRemindKey,
  sortCountdowns,
  subtractCalendarDays,
} from "./countdownService";
import type { Countdown } from "../types/countdown";

function mkCountdown(overrides: Partial<Countdown> & { id: number }): Countdown {
  return {
    sync_id: `sync-${overrides.id}`,
    title: `item-${overrides.id}`,
    note: null,
    target_date: "2027-01-10",
    mode: "countdown",
    repeat_type: "none",
    category: "other",
    pinned: 0,
    order_index: overrides.id,
    remind_days_before: null,
    remind_time: null,
    remind_last_key: null,
    created_time: "2026-12-01T00:00:00Z",
    updated_time: null,
    ...overrides,
  };
}

describe("countdownService 公历日期与重复规则", () => {
  it("严格校验公历日期并拒绝不存在的日期", () => {
    expect(isValidYmd("2024-02-29")).toBe(true);
    expect(isValidYmd("2026-02-29")).toBe(false);
    expect(isValidYmd("2026-04-31")).toBe(false);
    expect(isValidYmd("2026-13-01")).toBe(false);
    expect(isValidYmd("2026-1-5")).toBe(false);
  });

  it("整日差覆盖跨年与闰年边界", () => {
    expect(diffCalendarDays("2026-12-31", "2027-01-01")).toBe(1);
    expect(diffCalendarDays("2024-02-28", "2024-03-01")).toBe(2);
    expect(diffCalendarDays("2026-02-28", "2026-03-01")).toBe(1);
    expect(diffCalendarDays("2026-12-31", "2026-12-25")).toBe(-6);
  });

  it("按设定日期与今天对比自动判定正数或倒数", () => {
    expect(inferCountdownMode("2003-11-17", "2026-12-31")).toBe("countup");
    expect(inferCountdownMode("2026-12-31", "2026-12-31")).toBe("countdown");
    expect(inferCountdownMode("2027-03-20", "2026-12-31")).toBe("countdown");
  });

  it("自适应 年·月·周·天 拆分及单位切换列表准确", () => {
    expect(breakdownCalendarSpan("2003-11-17", "2026-12-31")).toEqual({
      years: 23,
      months: 1,
      weeks: 2,
      days: 0,
      remDaysAfterMonths: 14,
    });
    expect(breakdownCalendarSpan("2026-12-31", "2027-03-20")).toEqual({
      years: 0,
      months: 2,
      weeks: 2,
      days: 6,
      remDaysAfterMonths: 20,
    });
    expect(breakdownCalendarSpan("2026-01-31", "2026-03-01")).toEqual({
      years: 0,
      months: 1,
      weeks: 0,
      days: 1,
      remDaysAfterMonths: 1,
    });

    expect(availableUnitModes(5)).toEqual(["days"]);
    expect(availableUnitModes(15)).toEqual(["days", "weeks"]);
    expect(
      availableUnitModes(79, breakdownCalendarSpan("2026-12-31", "2027-03-20")),
    ).toEqual(["days", "months", "weeks"]);
    expect(
      availableUnitModes(8445, breakdownCalendarSpan("2003-11-17", "2026-12-31")),
    ).toEqual(["ymd", "months", "weeks", "days"]);
    expect(defaultUnitMode(79)).toBe("days");
    expect(defaultUnitMode(8445)).toBe("ymd");

    const bday = describeCountdown(
      { target_date: "2003-11-17", mode: "countup", repeat_type: "yearly" },
      "2026-12-31",
    );
    expect(formatDisplayParts(bday, "ymd")).toEqual([
      { value: "23", unit: "年" },
      { value: "1", unit: "月" },
      { value: "2", unit: "周" },
    ]);
    expect(formatDisplayParts(bday, "months")).toEqual([
      { value: "277", unit: "月" },
      { value: "14", unit: "天" },
    ]);
    expect(formatDisplayParts(bday, "days")).toEqual([{ value: "8445", unit: "天" }]);
    expect(formatDisplayParts(bday, "weeks")).toEqual([
      { value: "1206", unit: "周" },
      { value: "3", unit: "天" },
    ]);
  });

  it("每年重复正确处理闰日 02-29 夹紧与闰年恢复", () => {
    expect(clampedYmd(2026, 2, 29)).toBe("2026-02-28");
    expect(nextOccurrenceDate("2024-02-29", "yearly", "2026-02-28")).toBe("2026-02-28");
    expect(nextOccurrenceDate("2024-02-29", "yearly", "2026-03-01")).toBe("2027-02-28");
    expect(nextOccurrenceDate("2024-02-29", "yearly", "2027-03-01")).toBe("2028-02-29");
    expect(nextOccurrenceDate("2024-02-29", "yearly", "2028-02-29")).toBe("2028-02-29");
  });

  it("每月重复正确处理 31 号月末夹紧与跨年", () => {
    expect(nextOccurrenceDate("2026-01-31", "monthly", "2026-02-10")).toBe("2026-02-28");
    expect(nextOccurrenceDate("2026-01-31", "monthly", "2024-02-10")).toBe("2024-02-29");
    expect(nextOccurrenceDate("2026-01-31", "monthly", "2026-03-01")).toBe("2026-03-31");
    expect(nextOccurrenceDate("2026-01-31", "monthly", "2026-04-01")).toBe("2026-04-30");
    expect(nextOccurrenceDate("2026-01-15", "monthly", "2026-12-20")).toBe("2027-01-15");
  });

  it("周期进度条按本周期已走过天数正确计算", () => {
    expect(computeCycleProgress("2027-03-20", "none", "2026-12-31")).toBeNull();
    expect(computeCycleProgress("2003-11-17", "yearly", "2026-12-31")).toBeCloseTo(44 / 365, 4);
    expect(computeCycleProgress("2026-01-31", "monthly", "2026-02-14")).toBeCloseTo(0.5, 4);
    expect(computeCycleProgress("2003-11-17", "yearly", "2026-11-17")).toBe(1);
  });

  it("倒数与正数纪念日展示文案、下次天数及周年次数判定准确", () => {
    expect(
      describeCountdown({ target_date: "2027-01-18", mode: "countdown", repeat_type: "none" }, "2026-12-31"),
    ).toMatchObject({ kind: "remaining", days: 18, headline: "还有 18 天" });

    expect(
      describeCountdown({ target_date: "2026-12-31", mode: "countdown", repeat_type: "none" }, "2026-12-31"),
    ).toMatchObject({ kind: "today", days: 0, headline: "就是今天" });

    expect(
      describeCountdown({ target_date: "2026-12-25", mode: "countdown", repeat_type: "none" }, "2026-12-31"),
    ).toMatchObject({ kind: "overdue", days: 6, headline: "已过期 6 天" });

    expect(
      describeCountdown({ target_date: "2003-11-17", mode: "countup", repeat_type: "yearly" }, "2026-12-31"),
    ).toMatchObject({
      kind: "elapsed",
      days: 8445,
      headline: "已过 8445 天",
      nextRepeatDays: 321,
      nextOccurrenceCount: 24,
      dateLabel: "下次 11-17 · 321 天后",
    });

    expect(
      describeCountdown({ target_date: "2025-12-31", mode: "countup", repeat_type: "yearly" }, "2026-12-31"),
    ).toMatchObject({
      kind: "elapsed",
      days: 365,
      nextRepeatDays: 0,
      nextOccurrenceCount: 1,
      dateLabel: "今天纪念日",
    });

    expect(
      describeCountdown({ target_date: "2026-12-31", mode: "countup", repeat_type: "none" }, "2026-12-31"),
    ).toMatchObject({ kind: "today", headline: "就是今天" });

    expect(
      describeCountdown({ target_date: "2027-01-05", mode: "countup", repeat_type: "none" }, "2026-12-31"),
    ).toMatchObject({ kind: "future", days: 5, headline: "5 天后开始" });
  });

  it("排序置顶优先、同组按 order_index 稳定排序且 null 置后", () => {
    const items = [
      mkCountdown({ id: 1, pinned: 0, order_index: null }),
      mkCountdown({ id: 2, pinned: 0, order_index: 2 }),
      mkCountdown({ id: 3, pinned: 1, order_index: 5 }),
      mkCountdown({ id: 4, pinned: 0, order_index: 1 }),
      mkCountdown({ id: 5, pinned: 1, order_index: 1 }),
      mkCountdown({ id: 6, pinned: 0, order_index: null }),
    ];
    expect(sortCountdowns(items).map((x) => x.id)).toEqual([5, 3, 4, 2, 1, 6]);
  });

  it("筛选状态下同组重排只置换可见槽位，不打乱隐藏项顺序", () => {
    const items = [
      mkCountdown({ id: 10, category: "exam", order_index: 0 }),
      mkCountdown({ id: 20, category: "birthday", order_index: 1 }),
      mkCountdown({ id: 30, category: "other", order_index: 2 }),
      mkCountdown({ id: 40, category: "birthday", order_index: 3 }),
    ];
    const updates = computeGroupReorderUpdates(items, false, [40, 20]);
    expect(updates).toEqual([
      { id: 10, order_index: 0 },
      { id: 40, order_index: 1 },
      { id: 30, order_index: 2 },
      { id: 20, order_index: 3 },
    ]);
  });
});

describe("countdownService 提前提醒与周期锚点去重", () => {
  it("校验提前天数与 HH:mm 时刻并支持纯公历日期减法", () => {
    expect(isValidRemindDaysBefore(0)).toBe(true);
    expect(isValidRemindDaysBefore(1)).toBe(true);
    expect(isValidRemindDaysBefore(3)).toBe(true);
    expect(isValidRemindDaysBefore(7)).toBe(true);
    expect(isValidRemindDaysBefore(2)).toBe(false);
    expect(isValidRemindDaysBefore(null)).toBe(false);

    expect(isValidRemindTime("00:00")).toBe(true);
    expect(isValidRemindTime("09:05")).toBe(true);
    expect(isValidRemindTime("23:59")).toBe(true);
    expect(isValidRemindTime("24:00")).toBe(false);
    expect(isValidRemindTime("9:00")).toBe(false);

    expect(subtractCalendarDays("2027-01-02", 3)).toBe("2026-12-30");
    expect(subtractCalendarDays("2024-03-01", 1)).toBe("2024-02-29");
    expect(subtractCalendarDays("2026-03-01", 1)).toBe("2026-02-28");
    expect(formatRemindBadgeLabel(0, "09:00")).toBe("当天 09:00");
    expect(formatRemindBadgeLabel(3, "20:30")).toBe("提前3天 20:30");
  });

  it("覆盖提前 0/1/3/7 天精确触发点与未到点不触发", () => {
    for (const days of [0, 1, 3, 7] as const) {
      const item = mkCountdown({
        id: 100 + days,
        target_date: "2027-01-10",
        repeat_type: "none",
        remind_days_before: days,
        remind_time: "09:00",
      });
      const triggerDay = subtractCalendarDays("2027-01-10", days);
      const before = new Date(`${triggerDay}T08:59:59`);
      const atTime = new Date(`${triggerDay}T09:00:00`);

      const evBefore = evaluateCountdownReminder(item, before);
      expect(evBefore?.due).toBe(false);
      expect(evBefore?.nextWakeAtMs).toBe(atTime.getTime());

      const evAt = evaluateCountdownReminder(item, atTime);
      expect(evAt?.due).toBe(true);
      expect(evAt?.occurrenceKey).toBe("2027-01-10");
      expect(evAt?.daysRemaining).toBe(days);
    }
  });

  it("支持跨午夜与晚开机补弹，超过一次性发生日当天末尾不再补弹", () => {
    const item = mkCountdown({
      id: 1,
      target_date: "2027-01-10",
      repeat_type: "none",
      remind_days_before: 3,
      remind_time: "09:00",
    });

    // 提前 3 天提醒在次日开机补弹，剩余天数如实变为 2
    const nextDay = evaluateCountdownReminder(item, new Date(2027, 0, 8, 10, 0, 0));
    expect(nextDay?.due).toBe(true);
    expect(nextDay?.daysRemaining).toBe(2);

    // 发生日当天深夜仍可补弹，显示「今天」（daysRemaining = 0）
    const endOfTarget = evaluateCountdownReminder(item, new Date(2027, 0, 10, 23, 59, 0));
    expect(endOfTarget?.due).toBe(true);
    expect(endOfTarget?.daysRemaining).toBe(0);

    // 跨过发生日午夜（2027-01-11 00:00），一次性目标不再补弹
    const afterMidnight = evaluateCountdownReminder(item, new Date(2027, 0, 11, 0, 0, 0));
    expect(afterMidnight?.due).toBe(false);
    expect(afterMidnight?.nextWakeAtMs).toBeNull();
  });

  it("同一周期确认后不重复触发，一次性正数纪念日已过去时不提醒", () => {
    const acked = mkCountdown({
      id: 2,
      target_date: "2027-01-10",
      repeat_type: "none",
      remind_days_before: 3,
      remind_time: "09:00",
      remind_last_key: "2027-01-10",
    });
    expect(evaluateCountdownReminder(acked, new Date(2027, 0, 7, 12, 0, 0))?.due).toBe(false);
    expect(evaluateCountdownReminder(acked, new Date(2027, 0, 10, 9, 0, 0))?.due).toBe(false);
    expect(evaluateCountdownReminder(acked, new Date(2027, 0, 10, 9, 0, 0))?.nextWakeAtMs).toBeNull();

    const pastOneOffCountup = mkCountdown({
      id: 3,
      target_date: "2025-07-21",
      mode: "countup",
      repeat_type: "none",
      remind_days_before: 1,
      remind_time: "09:00",
    });
    expect(evaluateCountdownReminder(pastOneOffCountup, new Date(2027, 0, 2, 10, 0, 0))).toBeNull();
  });

  it("每月与每年重复（含月末 31 号与闰日 02-29）跨入新周期后自动重武装", () => {
    const monthly31 = mkCountdown({
      id: 10,
      target_date: "2026-01-31",
      repeat_type: "monthly",
      remind_days_before: 1,
      remind_time: "09:00",
      remind_last_key: "2026-02-28",
    });
    // 2/28 已确认，当天不重弹且下一次唤醒排在 3/30 09:00
    const ackFeb = evaluateCountdownReminder(monthly31, new Date(2026, 1, 28, 12, 0, 0));
    expect(ackFeb?.due).toBe(false);
    expect(ackFeb?.nextWakeAtMs).toBe(new Date(2026, 2, 30, 9, 0, 0).getTime());

    // 跨入 3 月后自动重武装，3/30 09:00 再次触发
    const marTrigger = evaluateCountdownReminder(monthly31, new Date(2026, 2, 30, 9, 0, 0));
    expect(marTrigger?.due).toBe(true);
    expect(marTrigger?.occurrenceKey).toBe("2026-03-31");
    expect(marTrigger?.daysRemaining).toBe(1);

    // 每年重复的正数纪念日（出生日期）同样支持提前提醒与跨年重武装
    const leapBirthday = mkCountdown({
      id: 11,
      target_date: "2004-02-29",
      mode: "countup",
      repeat_type: "yearly",
      remind_days_before: 1,
      remind_time: "08:30",
      remind_last_key: "2027-02-28",
    });
    // 2028 为闰年，发生日恢复 2028-02-29，提醒日在 2028-02-28 08:30
    const leapWake = evaluateCountdownReminder(leapBirthday, new Date(2027, 2, 1, 10, 0, 0));
    expect(leapWake?.due).toBe(false);
    expect(leapWake?.occurrenceKey).toBe("2028-02-29");
    expect(leapWake?.nextWakeAtMs).toBe(new Date(2028, 1, 28, 8, 30, 0).getTime());

    const leapDue = evaluateCountdownReminder(leapBirthday, new Date(2028, 1, 28, 8, 30, 0));
    expect(leapDue?.due).toBe(true);
    expect(leapDue?.occurrenceKey).toBe("2028-02-29");
  });

  it("修改目标日、模式、重复类型或提醒参数时判定需重置周期标记", () => {
    const base = {
      target_date: "2027-01-10",
      mode: "countdown" as const,
      repeat_type: "yearly" as const,
      remind_days_before: 3,
      remind_time: "09:00",
    };
    expect(shouldResetCountdownRemindKey(base, { ...base })).toBe(false);
    expect(shouldResetCountdownRemindKey(base, { ...base, target_date: "2027-01-12" })).toBe(true);
    expect(shouldResetCountdownRemindKey(base, { ...base, repeat_type: "monthly" })).toBe(true);
    expect(shouldResetCountdownRemindKey(base, { ...base, mode: "countup" })).toBe(true);
    expect(shouldResetCountdownRemindKey(base, { ...base, remind_days_before: 1 })).toBe(true);
    expect(shouldResetCountdownRemindKey(base, { ...base, remind_time: "10:00" })).toBe(true);
  });

  it("聚合到期列表与忽略已投递会话键的最早唤醒时间", () => {
    const a = mkCountdown({
      id: 1,
      target_date: "2027-01-05",
      remind_days_before: 3,
      remind_time: "09:00",
    });
    const b = mkCountdown({
      id: 2,
      target_date: "2027-01-08",
      remind_days_before: 1,
      remind_time: "10:00",
    });
    const now = new Date(2027, 0, 2, 12, 0, 0);
    const due = getDueCountdownReminders([a, b], now);
    expect(due.map((d) => d.item.id)).toEqual([1]);

    expect(getNextCountdownWakeMs([a, b], now)).toBe(now.getTime());
    const ignored = new Set([countdownReminderKey(1, "2027-01-05")]);
    expect(getNextCountdownWakeMs([a, b], now, ignored)).toBe(
      new Date(2027, 0, 7, 10, 0, 0).getTime(),
    );
  });
});
