// 顶栏动态时段胶囊纯格式化逻辑：复用 clock.ts / slotBounds.ts 分界线规则。
import { currentClockSlot, type ClockSlot } from "./clock";

export const CLOCK_SLOT_LABELS: Record<ClockSlot, string> = {
  morning: "早间",
  noon: "午间",
  evening: "晚间",
  rest: "休息",
};

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;

export interface TitlebarClockSnapshot {
  slot: ClockSlot;
  timeText: string; // HH:mm
  slotLabel: string; // 早间 / 午间 / 晚间 / 休息
  dateText: string; // M月D日 · 周X
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatTitlebarClock(d: Date = new Date()): TitlebarClockSnapshot {
  const slot = currentClockSlot(d);
  return {
    slot,
    timeText: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
    slotLabel: CLOCK_SLOT_LABELS[slot],
    dateText: `${d.getMonth() + 1}月${d.getDate()}日 · ${WEEKDAYS[d.getDay()]}`,
  };
}

/** 距下一整分钟边界的毫秒数（至少 1s），避免每分钟空转轮询。 */
export function msUntilNextMinute(d: Date = new Date()): number {
  const elapsed = d.getSeconds() * 1000 + d.getMilliseconds();
  return Math.max(1000, 60_000 - elapsed);
}
