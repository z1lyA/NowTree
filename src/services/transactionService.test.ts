import { describe, it, expect } from "vitest";
import {
  buildCategoryPatch,
  canShowInNext,
  sourceText,
  canDeferToTomorrow,
  deferToTomorrowPatch,
  partitionProjectChildren,
  collectCompletedProjectArchiveIds,
  mergeSnapshotsForRestore,
  nextTogglePatch,
  parentCandidates,
  attachToParentPatch,
  txSnapshotOf,
  isSameSnapshot,
} from "./transactionService";
import type { TxSnapshot } from "./transactionService";
import type { Transaction } from "../types/transaction";

function mk(p: Partial<Transaction>): Transaction {
  return {
    id: 1,
    title: "t",
    note: null,
    category: "next_action",
    status: "active",
    deadline_type: "none",
    deadline_date: null,
    priority: null,
    created_time: "2026-01-01T00:00:00.000Z",
    completed_time: null,
    updated_time: null,
    parent_id: null,
    show_in_next: false,
    deleted: false,
    order_index: null,
    reminder_time: null,
    reminder_done: 0,
    time_slot: "none",
    sync_id: null,
    deleted_at: null,
    wait_auto_next: false,
    archived_at: null,
    repeat_rule: null,
    next_due_date: null,
    repeat_skips: null,
    next_order_index: null,
    converted_at: null,
    ...p,
  };
}

describe("buildCategoryPatch", () => {
  it("next_action 离开 Next：清 parent_id / time_slot / show_in_next", () => {
    const tx = mk({ category: "next_action", parent_id: 5, time_slot: "morning", show_in_next: true });
    const patch = buildCategoryPatch(tx, "waiting");
    expect(patch).toEqual({
      category: "waiting",
      clear_parent: true,
      time_slot: "none",
      show_in_next: false,
    });
  });
  it("waiting/someday 改类别：仅改 category，保留 show_in_next", () => {
    const tx = mk({ category: "someday", show_in_next: true });
    const patch = buildCategoryPatch(tx, "waiting");
    expect(patch).toEqual({ category: "waiting" });
  });
  it("waiting / someday 改成顶层 Project：清 show_in_next + time_slot", () => {
    const w = mk({ category: "waiting", show_in_next: true, time_slot: "morning" });
    expect(buildCategoryPatch(w, "project")).toEqual({
      category: "project",
      show_in_next: false,
      time_slot: "none",
    });
    const s = mk({ category: "someday", show_in_next: true, time_slot: "noon" });
    expect(buildCategoryPatch(s, "project")).toEqual({
      category: "project",
      show_in_next: false,
      time_slot: "none",
    });
  });
  it("类别未变：不产任何补丁（不误清 show_in_next / time_slot）", () => {
    const tx = mk({ category: "next_action", time_slot: "morning", show_in_next: true });
    expect(buildCategoryPatch(tx, "next_action")).toEqual({});
  });
});

describe("canShowInNext", () => {
  it("waiting / someday → true", () => {
    expect(canShowInNext("waiting")).toBe(true);
    expect(canShowInNext("someday")).toBe(true);
  });
  it("next_action / project → false", () => {
    expect(canShowInNext("next_action")).toBe(false);
    expect(canShowInNext("project")).toBe(false);
  });
});

describe("nextTogglePatch (1.1.4 取消展示清时段)", () => {
  it("取消展示(show_in_next=false) → 同时清 time_slot", () => {
    expect(nextTogglePatch(false)).toEqual({ show_in_next: false, time_slot: "none" });
  });
  it("加入展示(show_in_next=true) → 只翻旗子、不动时段", () => {
    expect(nextTogglePatch(true)).toEqual({ show_in_next: true });
  });
});

describe("sourceText", () => {
  it("有父事务 → Project 来源", () => {
    expect(sourceText(mk({ parent_id: 3 }))).toBe("来源：Project");
  });
  it("waiting 透出 → Waiting 来源", () => {
    expect(sourceText(mk({ category: "waiting" }))).toBe("来源：Waiting");
  });
  it("someday 透出 → Someday 来源", () => {
    expect(sourceText(mk({ category: "someday" }))).toBe("来源：Someday");
  });
  it("普通 next_action 无父 → null", () => {
    expect(sourceText(mk({ category: "next_action", parent_id: null }))).toBeNull();
  });
});

describe("canDeferToTomorrow / deferToTomorrowPatch (1.7.2)", () => {
  const now = new Date(2026, 11, 30, 12, 0, 0); // 2026-12-30

  it("未逾期的 today 原生项与 show_in_next 外来项均允许推迟", () => {
    expect(canDeferToTomorrow(mk({ deadline_type: "today", deadline_date: "2026-12-30" }), now)).toBe(true);
    expect(
      canDeferToTomorrow(
        mk({ category: "next_action", parent_id: 9, show_in_next: true, deadline_type: "today", deadline_date: "2026-12-30" }),
        now,
      ),
    ).toBe(true);
    expect(
      canDeferToTomorrow(
        mk({ category: "waiting", show_in_next: true, deadline_type: "today", deadline_date: "2026-12-30" }),
        now,
      ),
    ).toBe(true);
    expect(
      canDeferToTomorrow(
        mk({ category: "someday", show_in_next: true, deadline_type: "today", deadline_date: "2026-12-30" }),
        now,
      ),
    ).toBe(true);
  });

  it("已逾期 today、已完成、习惯及非 today 期限均不允许推迟", () => {
    expect(canDeferToTomorrow(mk({ deadline_type: "today", deadline_date: "2026-12-29" }), now)).toBe(false);
    expect(canDeferToTomorrow(mk({ status: "completed", deadline_type: "today", deadline_date: "2026-12-30" }), now)).toBe(false);
    expect(
      canDeferToTomorrow(
        mk({ repeat_rule: "weekly_count:3", deadline_type: "today", deadline_date: "2026-12-30" }),
        now,
      ),
    ).toBe(false);
    for (const dt of ["none", "tomorrow", "week", "next_week", "month"] as const) {
      expect(canDeferToTomorrow(mk({ deadline_type: dt }), now)).toBe(false);
    }
    expect(canDeferToTomorrow(mk({ deadline_type: "date", deadline_date: "2027-01-05" }), now)).toBe(false);
    expect(canDeferToTomorrow(mk({ deadline_type: "date", deadline_date: "2026-12-20" }), now)).toBe(false);
  });

  it("deferToTomorrowPatch 正确处理跨月末且不含 show_in_next / reminder_time", () => {
    const patch = deferToTomorrowPatch(new Date(2026, 11, 31, 20, 0, 0));
    expect(patch).toEqual({
      deadline_type: "tomorrow",
      deadline_date: "2027-01-01",
      time_slot: "none",
    });
    expect("show_in_next" in patch).toBe(false);
    expect("reminder_time" in patch).toBe(false);
  });
});

describe("partitionProjectChildren (1.7.2 已完成子事务收纳)", () => {
  it("空列表返回空 pending 与 completed", () => {
    expect(partitionProjectChildren([])).toEqual({ pending: [], completed: [] });
  });

  it("全未完成 / 全已完成分别归入对应分组", () => {
    const p1 = mk({ id: 1, status: "active" });
    const p2 = mk({ id: 2, status: "active" });
    const c1 = mk({ id: 3, status: "completed" });
    const c2 = mk({ id: 4, status: "completed" });
    expect(partitionProjectChildren([p1, p2])).toEqual({ pending: [p1, p2], completed: [] });
    expect(partitionProjectChildren([c1, c2])).toEqual({ pending: [], completed: [c1, c2] });
  });

  it("混合状态保持各自原有顺序且不修改原输入数组", () => {
    const items = [
      mk({ id: 10, status: "completed" }),
      mk({ id: 20, status: "active" }),
      mk({ id: 30, status: "completed" }),
      mk({ id: 40, status: "active" }),
      mk({ id: 50, status: "completed" }),
    ];
    const snapshot = items.map((t) => t.id);
    const { pending, completed } = partitionProjectChildren(items);
    expect(pending.map((t) => t.id)).toEqual([20, 40]);
    expect(completed.map((t) => t.id)).toEqual([10, 30, 50]);
    expect(items.map((t) => t.id)).toEqual(snapshot);
  });
});

describe("collectCompletedProjectArchiveIds (1.1.11 整项目归档)", () => {
  it("只归档已完成的顶层 Project 及其全部子任务，不归档未完结 Project 的已完成子任务", () => {
    const pDone = mk({ id: 1, category: "project", status: "completed" });
    const pDoneChild = mk({ id: 2, parent_id: 1, status: "completed" });
    const pActive = mk({ id: 3, category: "project", status: "active" });
    const pActiveDoneChild = mk({ id: 4, parent_id: 3, status: "completed" });
    const pActiveOpenChild = mk({ id: 5, parent_id: 3, status: "active" });
    const pEmptyDone = mk({ id: 6, category: "project", status: "completed" });
    const items = [pDone, pDoneChild, pActive, pActiveDoneChild, pActiveOpenChild, pEmptyDone];

    const ids = collectCompletedProjectArchiveIds(items, [pDone, pActive, pEmptyDone]).sort(
      (a, b) => a - b,
    );
    expect(ids).toEqual([1, 2, 6]);
  });
});

describe("mergeSnapshotsForRestore (1.1.11 撤销快照拓扑排序)", () => {
  it("去重并保证父在前、子在后", () => {
    const parent = mk({ id: 10, category: "project", parent_id: null });
    const child = mk({ id: 11, parent_id: 10 });
    const grand = mk({ id: 12, parent_id: 11 });
    const ordered = mergeSnapshotsForRestore([[grand, child], [parent, child]]);
    expect(ordered.map((t) => t.id)).toEqual([10, 11, 12]);
  });
});

// ── 1.1.4 新增：编辑弹窗改 Project 可选父事务 ──────────────────────
describe("parentCandidates (父事务候选)", () => {
  const items = [
    mk({ id: 1, category: "project", parent_id: null }),
    mk({ id: 2, category: "project", parent_id: null, status: "completed" }),
    mk({ id: 3, category: "project", parent_id: 1 }), // 子事务（异常态）→ 排除
    mk({ id: 4, category: "waiting", parent_id: null }),
    mk({ id: 5, category: "project", parent_id: null }),
  ];
  it("只保留顶层未完成的 Project", () => {
    expect(parentCandidates(items).map((t) => t.id)).toEqual([1, 5]);
  });
  it("excludeId 排除自身", () => {
    expect(parentCandidates(items, 1).map((t) => t.id)).toEqual([5]);
  });
});

describe("attachToParentPatch (挂父补丁)", () => {
  it("落 next_action + 写 parent_id + 追加到末尾 + 清时段槽", () => {
    const siblings = [
      mk({ id: 10, parent_id: 9, order_index: 2 }),
      mk({ id: 11, parent_id: 9, order_index: 7 }),
    ];
    const tx = mk({ id: 1, category: "waiting", show_in_next: false, time_slot: "morning" });
    expect(attachToParentPatch(tx, 9, siblings)).toEqual({
      category: "next_action",
      parent_id: 9,
      order_index: 8,
      time_slot: "none",
    });
  });
  it("show_in_next=true 时保留时段槽；目标父下无子事务则 order_index 从 0 起", () => {
    const tx = mk({ id: 1, category: "someday", show_in_next: true, time_slot: "noon" });
    expect(attachToParentPatch(tx, 9, [])).toEqual({
      category: "next_action",
      parent_id: 9,
      order_index: 0,
    });
  });
});

describe("isSameSnapshot (编辑保存改动检测)", () => {
  const base: TxSnapshot = txSnapshotOf(
    mk({ title: "a", note: "n", priority: 2, category: "waiting" }),
  );
  it("完全一致 → true", () => {
    expect(isSameSnapshot(base, { ...base })).toBe(true);
  });
  it("note 空串 vs null → true（归一化后相同）", () => {
    expect(isSameSnapshot({ ...base, note: "" }, { ...base, note: null })).toBe(true);
  });
  it("priority null vs 1 → true（老数据兼容）", () => {
    expect(isSameSnapshot({ ...base, priority: null }, { ...base, priority: 1 })).toBe(true);
  });
  it("注意：priority null vs 2 → false（真实改动仍然识别）", () => {
    expect(isSameSnapshot({ ...base, priority: null }, { ...base, priority: 2 })).toBe(false);
  });

  const mutations: Array<[string, Partial<TxSnapshot>]> = [
    ["title", { title: "b" }],
    ["note", { note: "x" }],
    ["category", { category: "project" }],
    ["priority", { priority: 5 }],
    ["deadline_type", { deadline_type: "today" }],
    ["deadline_date", { deadline_date: "2026-10-30" }],
    ["reminder_time", { reminder_time: "2026-10-30T09:00" }],
    ["parent_id", { parent_id: 7 }],
  ];
  it.each(mutations)("%s 改动 → false", (_key, patch) => {
    expect(isSameSnapshot(base, { ...base, ...patch })).toBe(false);
  });
});
