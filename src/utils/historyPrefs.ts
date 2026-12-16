// 1.1.11：历史与统计（1.4.0 Stats）共享的「包含习惯」偏好开关。
// 默认关闭，存于 localStorage，零数据库迁移。
// 1.4.0：Stats 页与历史弹窗可能同时挂载（弹窗盖在 Stats 上），所以写入时广播一次，
// 让 useIncludeHabits 的所有订阅者同步刷新——否则弹窗里改了开关，关掉后 Stats 还是旧值。

import { useCallback, useSyncExternalStore } from "react";

const KEY = "nowtree_include_habits";
const CHANGE_EVENT = "nowtree:include-habits-changed";

export function loadIncludeHabits(): boolean {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

export function saveIncludeHabits(include: boolean): void {
  try {
    localStorage.setItem(KEY, include ? "1" : "0");
  } catch {
    /* 隐私模式 / 非浏览器环境静默忽略 */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

/** 订阅「包含习惯」偏好；返回 [当前值, 设置函数]。 */
export function useIncludeHabits(): [boolean, (include: boolean) => void] {
  const value = useSyncExternalStore(subscribe, loadIncludeHabits);
  const set = useCallback((include: boolean) => saveIncludeHabits(include), []);
  return [value, set];
}
