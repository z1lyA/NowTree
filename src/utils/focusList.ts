// 1.3.0：最小启动窗口（Focus 悬浮窗）的任务 ID 列表管理（localStorage + 跨窗广播）。
import { emit } from "@tauri-apps/api/event";

const FOCUS_IDS_KEY = "nowtree_focus_ids";
const FOCUS_OPEN_KEY = "nowtree_focus_open";

export function loadFocusIds(): number[] {
  try {
    const raw = localStorage.getItem(FOCUS_IDS_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.filter((x): x is number => typeof x === "number" && Number.isInteger(x)))];
  } catch {
    return [];
  }
}

export function saveFocusIds(ids: number[]): void {
  try {
    const unique = [...new Set(ids)];
    localStorage.setItem(FOCUS_IDS_KEY, JSON.stringify(unique));
    window.dispatchEvent(new CustomEvent("nowtree:focus-list-changed"));
    void emit("nowtree:focus-list-changed").catch(() => {});
  } catch {
    /* 浏览器或权限异常忽略 */
  }
}

export function addToFocusList(id: number): boolean {
  const cur = loadFocusIds();
  if (cur.includes(id)) return false;
  saveFocusIds([...cur, id]);
  return true;
}

export function removeFromFocusList(id: number): void {
  const cur = loadFocusIds();
  if (!cur.includes(id)) return;
  saveFocusIds(cur.filter((x) => x !== id));
}

export function loadFocusOpenState(): boolean {
  try {
    return localStorage.getItem(FOCUS_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveFocusOpenState(open: boolean): void {
  try {
    localStorage.setItem(FOCUS_OPEN_KEY, open ? "1" : "0");
  } catch {
    /* 忽略 */
  }
}
