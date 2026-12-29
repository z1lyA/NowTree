import { beforeEach, describe, expect, it } from "vitest";
import { formatTitlebarClock, msUntilNextMinute } from "./titlebarClock";
import { resetSlotBounds, setSlotBounds } from "./slotBounds";

describe("titlebarClock", () => {
  beforeEach(() => {
    resetSlotBounds();
  });

  it("按默认时段分界线（6/13/18）映射四个时段与日期文本", () => {
    // 2026-12-28 是周一
    expect(formatTitlebarClock(new Date(2026, 11, 28, 3, 5))).toEqual({
      slot: "rest",
      timeText: "03:05",
      slotLabel: "休息",
      dateText: "12月28日 · 周一",
    });
    expect(formatTitlebarClock(new Date(2026, 11, 28, 9, 42))).toEqual({
      slot: "morning",
      timeText: "09:42",
      slotLabel: "早间",
      dateText: "12月28日 · 周一",
    });
    expect(formatTitlebarClock(new Date(2026, 11, 28, 13, 0))).toEqual({
      slot: "noon",
      timeText: "13:00",
      slotLabel: "午间",
      dateText: "12月28日 · 周一",
    });
    expect(formatTitlebarClock(new Date(2026, 11, 28, 22, 18))).toEqual({
      slot: "evening",
      timeText: "22:18",
      slotLabel: "晚间",
      dateText: "12月28日 · 周一",
    });
  });

  it("复用自定义 slotBounds 分界线", () => {
    setSlotBounds({ morningStart: 8, noonStart: 12, eveningStart: 20 });
    expect(formatTitlebarClock(new Date(2026, 11, 28, 7, 59)).slot).toBe("rest");
    expect(formatTitlebarClock(new Date(2026, 11, 28, 8, 0)).slot).toBe("morning");
    expect(formatTitlebarClock(new Date(2026, 11, 28, 12, 30)).slot).toBe("noon");
    expect(formatTitlebarClock(new Date(2026, 11, 28, 19, 59)).slot).toBe("noon");
    expect(formatTitlebarClock(new Date(2026, 11, 28, 20, 0)).slot).toBe("evening");
  });

  it("计算距下一整分钟的毫秒数", () => {
    expect(msUntilNextMinute(new Date(2026, 11, 28, 9, 42, 15, 250))).toBe(44_750);
    expect(msUntilNextMinute(new Date(2026, 11, 28, 9, 42, 59, 800))).toBe(1000);
  });
});
