// 1.1.11：历史与统计（1.4.0 Stats）共享的「包含习惯」偏好开关。
// 默认关闭，存于 localStorage，零数据库迁移。

const KEY = "nowtree_include_habits";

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
}
