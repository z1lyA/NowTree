import { describe, it, expect } from "vitest";
import {
  availableUnitModes,
  breakdownCalendarSpan,
  clampedYmd,
  computeCycleProgress,
  computeGroupReorderUpdates,
  defaultUnitMode,
  describeCountdown,
  diffCalendarDays,
  formatDisplayParts,
  inferCountdownMode,
  isValidYmd,
  nextOccurrenceDate,
  sortCountdowns,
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
