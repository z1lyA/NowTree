// 1.8.0：Dates 视图子分页偏好（localStorage），为 v1.9.0 原位接入 Calendar 分页预留。
import { useCallback, useSyncExternalStore } from "react";

export type DatesTab = "countdowns" | "calendar";

const KEY = "nowtree_dates_tab";
const CHANGE_EVENT = "nowtree:dates-tab-changed";

export function loadDatesTab(): DatesTab {
  try {
    const raw = localStorage.getItem(KEY);
    return raw === "calendar" ? "calendar" : "countdowns";
  } catch {
    return "countdowns";
  }
}

export function saveDatesTab(tab: DatesTab): void {
  try {
    localStorage.setItem(KEY, tab);
  } catch {
    /* 隐私模式 / 非浏览器环境静默忽略 */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useDatesTab(): [DatesTab, (tab: DatesTab) => void] {
  const value = useSyncExternalStore(subscribe, loadDatesTab);
  const set = useCallback((tab: DatesTab) => saveDatesTab(tab), []);
  return [value, set];
}
