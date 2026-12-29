// 1.7.0：按当前真实钟点与 slotBounds 分界线实时返回时段与分界配置。
// 对齐到整分钟刷新，并在用户修改时段分界线、窗口聚焦或切回前台时立即同步（供侧栏树与林子氛围层共用）。
import { useEffect, useState } from "react";
import { currentClockSlot, type ClockSlot } from "../utils/clock";
import { getSlotBounds, SLOT_BOUNDS_EVENT, type SlotBounds } from "../utils/slotBounds";
import { msUntilNextMinute } from "../utils/titlebarClock";

export interface ClockSlotState {
  slot: ClockSlot;
  bounds: SlotBounds;
}

function readSnapshot(now: Date = new Date()): ClockSlotState {
  return {
    slot: currentClockSlot(now),
    bounds: { ...getSlotBounds() },
  };
}

export function useClockSlot(): ClockSlotState {
  const [state, setState] = useState<ClockSlotState>(() => readSnapshot());

  useEffect(() => {
    let timer: number | undefined;
    const refresh = () => {
      const now = new Date();
      const next = readSnapshot(now);
      setState((prev) =>
        prev.slot === next.slot &&
        prev.bounds.morningStart === next.bounds.morningStart &&
        prev.bounds.noonStart === next.bounds.noonStart &&
        prev.bounds.eveningStart === next.bounds.eveningStart
          ? prev
          : next,
      );
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, msUntilNextMinute(now));
    };
    timer = window.setTimeout(refresh, msUntilNextMinute());
    const onSync = () => refresh();
    window.addEventListener(SLOT_BOUNDS_EVENT, onSync);
    window.addEventListener("focus", onSync);
    document.addEventListener("visibilitychange", onSync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(SLOT_BOUNDS_EVENT, onSync);
      window.removeEventListener("focus", onSync);
      document.removeEventListener("visibilitychange", onSync);
    };
  }, []);

  return state;
}
