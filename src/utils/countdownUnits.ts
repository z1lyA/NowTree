// 1.8.0：每张倒数日卡片的显示单位偏好（localStorage，零数据库迁移）。
// 点击卡片主数字即可在自适应 年·月·周·天 / 天 / 周·天 间循环切换并持久记住。
import { useCallback, useSyncExternalStore } from "react";
import type { CountdownUnitMode } from "../services/countdownService";

const KEY = "nowtree_countdown_units";
const CHANGE_EVENT = "nowtree:countdown-units-changed";
const VALID = new Set<CountdownUnitMode>(["ymd", "months", "weeks", "days"]);

let cachedRaw: string | null | undefined;
let cachedMap: Record<string, CountdownUnitMode> = {};

function parseMap(raw: string | null): Record<string, CountdownUnitMode> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, CountdownUnitMode> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && VALID.has(v as CountdownUnitMode)) {
        out[k] = v as CountdownUnitMode;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function loadCountdownUnits(): Record<string, CountdownUnitMode> {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === cachedRaw) return cachedMap;
    cachedRaw = raw;
    cachedMap = parseMap(raw);
    return cachedMap;
  } catch {
    return cachedMap;
  }
}

export function saveCountdownUnit(id: number, mode: CountdownUnitMode): void {
  const cur = loadCountdownUnits();
  const next = { ...cur, [String(id)]: mode };
  const serialized = JSON.stringify(next);
  cachedRaw = serialized;
  cachedMap = next;
  try {
    localStorage.setItem(KEY, serialized);
  } catch {
    /* 隐私模式 / 非浏览器环境静默忽略 */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useCountdownUnits(): {
  units: Record<string, CountdownUnitMode>;
  setUnit: (id: number, mode: CountdownUnitMode) => void;
} {
  const units = useSyncExternalStore(subscribe, loadCountdownUnits);
  const setUnit = useCallback((id: number, mode: CountdownUnitMode) => {
    saveCountdownUnit(id, mode);
  }, []);
  return { units, setUnit };
}
