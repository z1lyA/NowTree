// 2.0：事务行第 2 行元信息（.tx-meta）的纯语义格式化。
// 为什么单独抽出：旧 TxMain 把 Emoji（⚠ ⏱ 🔔）和「来源：」前缀直接写在 JSX 里，
// 既没法单测，也让图标风格与文案耦合。这里只产出「类型 + 纯文本 + 是否逾期」，
// 图标由组件按 kind 选线性 SVG，逾期高亮由组件按 overdue 加样式。
import type { Transaction } from "../types/transaction";
import { deadlineOptionLabel, isDeadlineOverdue } from "../types/transaction";

export type TxMetaItem =
  | { kind: "deadline"; text: string; overdue: boolean }
  | { kind: "reminder"; text: string }
  | { kind: "source"; text: string };

export interface TxMetaOptions {
  showMeta?: boolean; // 是否显示期限与提醒（Inbox 行为 false）；默认 true
  showSource?: boolean; // 是否显示来源（Next 视图为 true）；默认 false
}

// 来源短文案：Next 视图里标出事务从哪来。2.0 起去掉「来源：」前缀，由图标表意。
// 判定顺序与旧 sourceText 一致（有父项优先算 Project）。
export function sourceLabel(t: Transaction): string | null {
  if (t.parent_id) return "Project";
  if (t.category === "waiting") return "Waiting";
  if (t.category === "someday") return "Someday";
  return null;
}

// 生成元信息条目，顺序固定为 期限 → 提醒 → 来源；返回空数组时调用方不渲染第 2 行。
// now 可注入，便于测试逾期判定与相对期限标签。
export function txMetaItems(
  t: Transaction,
  opts: TxMetaOptions = {},
  now: Date = new Date(),
): TxMetaItem[] {
  const { showMeta = true, showSource = false } = opts;
  const items: TxMetaItem[] = [];
  if (showMeta && t.deadline_type !== "none") {
    // 文案口径与 utils/txText.deadlineText 一致（具体日期显示日期，其余显示相对标签）
    const text =
      t.deadline_type === "date" && t.deadline_date
        ? t.deadline_date
        : deadlineOptionLabel(t.deadline_type, now);
    items.push({ kind: "deadline", text, overdue: isDeadlineOverdue(t, now) });
  }
  if (showMeta && t.reminder_time) {
    items.push({ kind: "reminder", text: t.reminder_time.replace("T", " ") });
  }
  if (showSource) {
    const src = sourceLabel(t);
    if (src) items.push({ kind: "source", text: src });
  }
  return items;
}
