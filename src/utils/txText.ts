// 0.1.20：把「截止时间翻译成中文标签」的 deadlineText 从三个视图收敛到单一来源。
// 三个视图原本各写一份几乎一模一样的函数，改文案要改三处；现在统一在此。
import type { Transaction } from "../types/transaction";
import { deadlineEndTime, deadlineOptionLabel, isDeadlineOverdue } from "../types/transaction";

// 返回某事务截止时间的简短人类可读标签（用于列表行 / 拖拽浮层）。
// - none：无截止（返回空串，调用方通常不渲染）
// - date 且带日期：直接显示日期串
// - 已完成的相对期限：固化为真实截止锚点日（YYYY-MM-DD），避免跨天后继续套用今天日期显示「今日 (M.D)」
// - 未完成的相对期限已逾期：按真实截止锚点日显示「已逾期（M.D）」，避免误显当前日期
// - 其余（未逾期的 today/week/month）：用 deadlineOptionLabel 生成「今日 / 本周…」等
function formatLocalYmd(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function deadlineText(t: Transaction, now: Date = new Date()): string {
  if (t.deadline_type === "none") return "";
  if (t.deadline_type === "date" && t.deadline_date) return t.deadline_date;
  if (t.status === "completed") {
    const end = deadlineEndTime(t.deadline_type, t.deadline_date, new Date(t.created_time));
    if (end) return formatLocalYmd(end);
  }
  if (isDeadlineOverdue(t, now)) {
    const end = deadlineEndTime(t.deadline_type, t.deadline_date, new Date(t.created_time));
    if (end) return `已逾期（${end.getMonth() + 1}.${end.getDate()}）`;
  }
  return deadlineOptionLabel(t.deadline_type, now);
}
