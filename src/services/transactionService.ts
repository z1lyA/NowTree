// 业务规则收口层（0.1.19）
// 把散落在各列表视图里的「类别迁移规则 / 是否在 Next 展示 / 来源标签」等纯逻辑
// 收拢到一处。视图只管渲染与交互，规则都在这里——以后改做法只翻这一本「食谱」。
import type { Category, DeadlineType, Transaction } from "../types/transaction";
import { byOrder, isDeadlineOverdue, resolveDeadline } from "../types/transaction";
import { isHabitTx } from "./habitService";

// 类别迁移补丁（原 GenericListView.catTarget 的业务核心）：
//   - inbox 禁止互转、拖到自己所在类别无操作：由调用方（视图）早返回拦截，本函数只产补丁；
//   - 原生 next_action 离开 Next：清 parent_id / time_slot / show_in_next（脱离 Next 上下文）；
//   - 1.1.4：任何类别改成顶层 Project → 清 show_in_next + time_slot（父 Project 不作为 Next 项，
//     否则 Waiting/Someday 凭 show_in_next 透出的项改 Project 后仍赖在 Next 里）；
//   - 其余 someday / waiting 互转：仅改 category，保持 show_in_next 与 time_slot 不变。
export function buildCategoryPatch(
  tx: Transaction,
  target: Category,
): Partial<Transaction> & { clear_parent?: boolean } {
  // 类别未变：不产任何补丁，避免下面几条规则误清 show_in_next / time_slot。
  if (tx.category === target) return {};
  if (tx.category === "next_action") {
    return { category: target, clear_parent: true, time_slot: "none", show_in_next: false };
  }
  if (target === "project") {
    return { category: target, show_in_next: false, time_slot: "none" };
  }
  return { category: target };
}

// Next 视图里「加入 Next」按钮何时出现：waiting / someday 透出到全局 Next。
export function canShowInNext(category: Category): boolean {
  return category === "waiting" || category === "someday";
}

// 切换「是否展示在 Next」(show_in_next) 时产出的补丁（NextToggleButton 三处共用）。
// 1.1.4 修复：取消展示时一并清掉 time_slot，否则拖到某时段后取消、下次再展示
// 仍会沿用旧时段直接落回原栏，绕过了「未分配时段」区。
export function nextTogglePatch(willShow: boolean): Partial<Transaction> {
  const patch: Partial<Transaction> = { show_in_next: willShow };
  if (!willShow) patch.time_slot = "none";
  return patch;
}

// Next 行内「来源」标签（Project 子项 / Waiting / Someday 凭 show_in_next 透出）。
export function sourceText(t: Transaction): string | null {
  if (t.parent_id) return "来源：Project";
  if (t.category === "waiting") return "来源：Waiting";
  if (t.category === "someday") return "来源：Someday";
  return null;
}

// 1.7.2：判定事务是否允许在 Next Actions 中悬停「今日」标签一键推迟到明天。
// 排除已完成、习惯（习惯自带「跳过今日」）、非 today 及已逾期的 today。
export function canDeferToTomorrow(tx: Transaction, now: Date = new Date()): boolean {
  if (tx.status === "completed") return false;
  if (isHabitTx(tx)) return false;
  if (tx.deadline_type !== "today") return false;
  if (isDeadlineOverdue(tx, now)) return false;
  return true;
}

// 1.7.2：生成「推迟到明天」补丁。
// 明确不写 show_in_next 与 reminder_time，确保原生项与外来透出项都留在 Next 且不丢失已设提醒。
export function deferToTomorrowPatch(now: Date = new Date()): Partial<Transaction> {
  const resolved = resolveDeadline("tomorrow", null, now);
  return {
    deadline_type: "tomorrow",
    deadline_date: resolved.date,
    time_slot: "none",
  };
}

// 某父事务的直接子事务（按 order 排序）——从传入的事务集合中筛选（C5：原在 ProjectListView
// 内联，属 service 职责，移出后视图只调用，避免 Feature Envy）。
export function childrenOf(items: Transaction[], pid: number): Transaction[] {
  return items.filter((t) => t.parent_id === pid).sort(byOrder);
}

// 1.7.2：把已排序的 Project 子事务拆分为未完成与已完成两组（保持各自原有顺序，不改原数组），
// 供 Project 视图将已完成子事务收纳到末尾摘要行。
export function partitionProjectChildren(children: readonly Transaction[]): {
  pending: Transaction[];
  completed: Transaction[];
} {
  const pending: Transaction[] = [];
  const completed: Transaction[] = [];
  for (const child of children) {
    if (child.status === "completed") completed.push(child);
    else pending.push(child);
  }
  return { pending, completed };
}

// 收集 rootId 的全部后代 id（向下，任意层级），不含 root 自身（B5：store 删除/彻底删除时在
// 本地缓存里移除整棵子树用；DB 级联已由后端 adapter 承担，store 不再重写遍历算法）。
export function collectSubtreeIds(items: Transaction[], rootId: number): number[] {
  const out: number[] = [];
  const stack = [rootId];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const t of items) {
      if (t.parent_id === cur) {
        out.push(t.id);
        stack.push(t.id);
      }
    }
  }
  return out;
}

// 父事务完成度：有子事务→已完成子事务占比(0~1)；无子事务→自身是否完成(0/1)。
// 同样只依赖传入的事务集合，不触碰视图的 active 状态（C5）。
export function parentDoneRatioOf(p: Transaction, items: Transaction[]): number {
  const kids = childrenOf(items, p.id);
  if (kids.length === 0) return p.status === "completed" ? 1 : 0;
  return kids.filter((k) => k.status === "completed").length / kids.length;
}

// 1.1.11：Project 视图「归档」候选计算：
// 规则：只归档「整体已完成（status === 'completed'）」的顶层 Project 及其全部子任务；
// 不单独归档未完结 Project 下的零散已完成子任务。
export function collectCompletedProjectArchiveIds(
  items: Transaction[],
  topProjects: Transaction[],
): number[] {
  const out = new Set<number>();
  for (const p of topProjects) {
    if (p.status === "completed") {
      out.add(p.id);
      for (const kidId of collectSubtreeIds(items, p.id)) {
        out.add(kidId);
      }
    }
  }
  return [...out];
}

// 1.1.11：合并多组被删快照（按 id 去重，保持父在前、子在后的插入顺序）。
export function mergeSnapshotsForRestore(groups: Transaction[][]): Transaction[] {
  const map = new Map<number, Transaction>();
  for (const g of groups) {
    for (const row of g) {
      if (!map.has(row.id)) map.set(row.id, row);
    }
  }
  const all = [...map.values()];
  // 拓扑排序：先插无父或父不在本批的，再插子项，确保外键顺序安全
  const out: Transaction[] = [];
  const placed = new Set<number>();
  const remaining = new Map(all.map((t) => [t.id, t]));
  while (remaining.size > 0) {
    let progressed = false;
    for (const [id, tx] of remaining) {
      if (tx.parent_id == null || !remaining.has(tx.parent_id) || placed.has(tx.parent_id)) {
        out.push(tx);
        placed.add(id);
        remaining.delete(id);
        progressed = true;
      }
    }
    if (!progressed) {
      // 极端环状脏数据兜底，避免死循环
      for (const tx of remaining.values()) out.push(tx);
      break;
    }
  }
  return out;
}

// ── 1.1.4 新增：编辑弹窗「改为 Project 并选择父事务」 ────────────────

// 可作为父事务的候选：顶层 Project（parent_id 为空）、未完成、非自己。
// items 传 store 的 active（已排除 deleted），这里再加 !deleted 兜底。
export function parentCandidates(items: Transaction[], excludeId?: number): Transaction[] {
  return items
    .filter(
      (t) =>
        t.category === "project" &&
        t.parent_id === null &&
        t.status !== "completed" &&
        !t.deleted &&
        t.id !== excludeId,
    )
    .sort(byOrder);
}

// 挂父补丁：UI 上「类型=Project + 选了父」，落库必须是 next_action + parent_id
// （NowTree 的子事务本就存为 next_action，见 store.addChild）。
// order_index 追加到目标父末尾，避免与新父已有子事务排序交错。
// show_in_next 一律不动；若该条挂父后不再出现在 Next，则清掉时段槽（与 nextTogglePatch 同口径）。
export function attachToParentPatch(
  tx: Transaction,
  parentId: number,
  items: Transaction[],
): Partial<Transaction> {
  const maxIdx = items
    .filter((t) => t.parent_id === parentId)
    .reduce((m, t) => Math.max(m, t.order_index ?? -1), -1);
  const patch: Partial<Transaction> = {
    category: "next_action",
    parent_id: parentId,
    order_index: maxIdx + 1,
  };
  if (!tx.show_in_next) patch.time_slot = "none";
  return patch;
}

// ── 1.1.4 新增：编辑保存的「是否真有改动」判定 ──────────────────────
// 只收录用户可编辑字段；派生字段（time_slot / order_index / reminder_done /
// wait_auto_next / updated_time）不计入——挂父等连带写入不单独触发提示。
export interface TxSnapshot {
  title: string;
  note: string | null;
  category: Category | null;
  priority: number | null;
  deadline_type: DeadlineType;
  deadline_date: string | null;
  reminder_time: string | null;
  parent_id: number | null;
}

export function txSnapshotOf(tx: Transaction): TxSnapshot {
  return {
    title: tx.title,
    note: tx.note,
    category: tx.category,
    priority: tx.priority,
    deadline_type: tx.deadline_type,
    deadline_date: tx.deadline_date,
    reminder_time: tx.reminder_time,
    parent_id: tx.parent_id,
  };
}

// 归一化后逐字段比较：
// - note：两侧 (x ?? "").trim() || null，避免「空串 vs null」误判为改动
// - priority：两侧 ?? 1，兼容老数据 priority=null（表单初值本就是 1，不该算改动）
// - reminder_time：两侧 || null
// - 其余严格 ===
export function isSameSnapshot(a: TxSnapshot, b: TxSnapshot): boolean {
  const note = (x: string | null) => (x ?? "").trim() || null;
  return (
    a.title === b.title &&
    note(a.note) === note(b.note) &&
    a.category === b.category &&
    (a.priority ?? 1) === (b.priority ?? 1) &&
    a.deadline_type === b.deadline_type &&
    a.deadline_date === b.deadline_date &&
    (a.reminder_time || null) === (b.reminder_time || null) &&
    a.parent_id === b.parent_id
  );
}
