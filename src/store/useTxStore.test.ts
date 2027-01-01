import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { useTxStore } from "./useTxStore";
import { mergeSnapshotsForRestore } from "../services/transactionService";
import * as toastMod from "../toast";

describe("useTxStore 物理删除、快照撤销、归档与 Project 联动（1.1.11）", () => {
  beforeEach(() => {
    useTxStore.setState({
      inbox: [],
      active: [],
      history: [],
      treePulseKey: 0,
      treeAmbientPulseKey: 0,
      loading: false,
      error: null,
      dragActive: false,
      dragOnTrash: false,
      dragOnFocus: false,
      dragShowNext: false,
      dragOnNext: false,
    });
  });

  it("Inbox 物理删除返回快照，撤销按原 id 恢复", async () => {
    await useTxStore.getState().addInbox("临时灵感");
    const created = useTxStore.getState().inbox[0];

    const removed = await useTxStore.getState().removeInbox(created.id);
    expect(removed.map((t) => t.id)).toEqual([created.id]);
    expect(useTxStore.getState().inbox.some((t) => t.id === created.id)).toBe(false);

    await useTxStore.getState().restoreSnapshots(removed);
    expect(useTxStore.getState().inbox.some((t) => t.id === created.id)).toBe(true);
  });

  it("单条 Next Action 物理删除返回快照，撤销按原 id 恢复", async () => {
    await useTxStore.getState().createTx({
      title: "买牛奶",
      category: "next_action",
      status: "active",
    });
    const created = useTxStore.getState().active[0];

    const removed = await useTxStore.getState().deleteTx(created.id);
    expect(removed.map((t) => t.id)).toEqual([created.id]);
    expect(useTxStore.getState().active.some((t) => t.id === created.id)).toBe(false);

    await useTxStore.getState().restoreSnapshots(removed);
    expect(useTxStore.getState().active.some((t) => t.id === created.id)).toBe(true);
  });

  it("删除带子树的 Project 级联物理删除整棵树，撤销整棵树按原 id 恢复", async () => {
    await useTxStore.getState().createTx({
      title: "发布 1.1.11",
      category: "project",
      status: "active",
    });
    const parent = useTxStore.getState().active.find((t) => t.title === "发布 1.1.11")!;
    await useTxStore.getState().addChild(parent.id, { title: "写迁移" });
    await useTxStore.getState().addChild(parent.id, { title: "补测试" });

    const removed = await useTxStore.getState().deleteTx(parent.id);
    expect(removed.length).toBe(3);
    expect(useTxStore.getState().active.some((t) => removed.some((r) => r.id === t.id))).toBe(false);

    await useTxStore.getState().restoreSnapshots(removed);
    const restored = useTxStore.getState().active.filter((t) => removed.some((r) => r.id === t.id));
    expect(restored.length).toBe(3);
    expect(restored.filter((t) => t.parent_id === parent.id).length).toBe(2);
  });

  it("批量删除多条（含 Project 与普通任务）可合并快照整体撤销", async () => {
    await useTxStore.getState().createTx({
      title: "等待回复",
      category: "waiting",
      status: "active",
    });
    await useTxStore.getState().createTx({
      title: "大项目",
      category: "project",
      status: "active",
    });
    const waiting = useTxStore.getState().active.find((t) => t.title === "等待回复")!;
    const proj = useTxStore.getState().active.find((t) => t.title === "大项目")!;
    await useTxStore.getState().addChild(proj.id, { title: "子步骤" });

    const r1 = await useTxStore.getState().deleteTx(waiting.id);
    const r2 = await useTxStore.getState().deleteTx(proj.id);
    const merged = mergeSnapshotsForRestore([r1, r2]);
    expect(merged.length).toBe(3);

    await useTxStore.getState().restoreSnapshots(merged);
    const ids = new Set(merged.map((t) => t.id));
    expect(useTxStore.getState().active.filter((t) => ids.has(t.id)).length).toBe(3);
  });

  it("Project 子任务全部勾完即时自动完成父壳并整组归档；单个已勾子任务禁用原地取消", async () => {
    await useTxStore.getState().createTx({
      title: "联动项目",
      category: "project",
      status: "active",
    });
    const parent = useTxStore.getState().active.find((t) => t.title === "联动项目")!;
    await useTxStore.getState().addChild(parent.id, { title: "子A" });
    await useTxStore.getState().addChild(parent.id, { title: "子B" });
    const kids = useTxStore.getState().active.filter((t) => t.parent_id === parent.id);

    await useTxStore.getState().toggleComplete(kids[0].id);
    expect(useTxStore.getState().active.find((t) => t.id === parent.id)?.status).toBe("active");

    // 禁用原地取消勾选
    await useTxStore.getState().toggleComplete(kids[0].id);
    expect(useTxStore.getState().active.find((t) => t.id === kids[0].id)?.status).toBe("completed");

    await useTxStore.getState().toggleComplete(kids[1].id);
    // 全部子任务完成后整项目自动归档离开 active
    expect(useTxStore.getState().active.some((t) => t.id === parent.id)).toBe(false);
    await useTxStore.getState().loadHistory();
    expect(useTxStore.getState().history.some((t) => t.id === parent.id)).toBe(true);
  });

  it("普通顶层事务勾选完成一刀切直接归档进历史", async () => {
    await useTxStore.getState().createTx({
      title: "一刀切任务",
      category: "next_action",
      status: "active",
    });
    const tx = useTxStore.getState().active.find((t) => t.title === "一刀切任务")!;
    await useTxStore.getState().toggleComplete(tx.id);

    expect(useTxStore.getState().active.some((t) => t.id === tx.id)).toBe(false);
    await useTxStore.getState().loadHistory();
    expect(useTxStore.getState().history.some((t) => t.id === tx.id)).toBe(true);
  });

  it("Next 拖拽排序只写 next_order_index，不覆盖 Project 子任务 order_index", async () => {
    await useTxStore.getState().createTx({
      title: "父项目",
      category: "project",
      status: "active",
    });
    const parent = useTxStore.getState().active.find((t) => t.title === "父项目")!;
    await useTxStore.getState().addChild(parent.id, { title: "子1" });
    await useTxStore.getState().addChild(parent.id, { title: "子2" });
    const kids = useTxStore.getState().active.filter((t) => t.parent_id === parent.id);
    await useTxStore.getState().reorder([kids[0].id, kids[1].id]);

    await useTxStore.getState().reorderNext([kids[1].id, kids[0].id]);
    const after0 = useTxStore.getState().active.find((t) => t.id === kids[0].id)!;
    const after1 = useTxStore.getState().active.find((t) => t.id === kids[1].id)!;
    expect(after0.order_index).toBe(0);
    expect(after1.order_index).toBe(1);
    expect(after1.next_order_index).toBe(0);
    expect(after0.next_order_index).toBe(1);
  });

  it("Next 跨栏拖入时段时，time_slot 与 next_order_index 同帧乐观更新（不先置顶）", async () => {
    await useTxStore.getState().createTx({
      title: "左栏项",
      category: "next_action",
      status: "active",
      time_slot: "none",
    });
    await useTxStore.getState().createTx({
      title: "早1",
      category: "next_action",
      status: "active",
      time_slot: "morning",
    });
    await useTxStore.getState().createTx({
      title: "早2",
      category: "next_action",
      status: "active",
      time_slot: "morning",
    });
    const list = useTxStore.getState().active;
    const leftTx = list.find((t) => t.title === "左栏项")!;
    const m1 = list.find((t) => t.title === "早1")!;
    const m2 = list.find((t) => t.title === "早2")!;

    await useTxStore.getState().reorderNext([leftTx.id, m1.id, m2.id]);
    // 发起跨栏到 morning 的第 1 位（m1 与 m2 之间）：同步阶段就应已写入新 time_slot 与目标顺序
    const pending = useTxStore
      .getState()
      .reorderNext([m1.id, leftTx.id, m2.id], { id: leftTx.id, time_slot: "morning" });

    const snap = useTxStore.getState().active;
    expect(snap.find((t) => t.id === leftTx.id)?.time_slot).toBe("morning");
    expect(snap.find((t) => t.id === m1.id)?.next_order_index).toBe(0);
    expect(snap.find((t) => t.id === leftTx.id)?.next_order_index).toBe(1);
    expect(snap.find((t) => t.id === m2.id)?.next_order_index).toBe(2);
    await pending;
  });

  it("习惯在 Next 拖改时段只影响当次，完成后推进到期并恢复规则默认时段", async () => {
    await useTxStore.getState().createTx({
      title: "夜跑",
      category: "next_action",
      status: "active",
      time_slot: "evening",
      repeat_rule: "weekly_count:3@evening",
      next_due_date: "2026-12-10",
    });
    const habit = useTxStore.getState().active.find((t) => t.title === "夜跑")!;
    // 模拟在 Next 拖到早时段
    await useTxStore.getState().updateTx(habit.id, { time_slot: "morning" });
    expect(useTxStore.getState().active.find((t) => t.id === habit.id)?.time_slot).toBe("morning");

    // 勾选完成 → 恢复规则默认晚时段并写入历史打卡
    await useTxStore.getState().toggleComplete(habit.id);
    const after = useTxStore.getState().active.find((t) => t.id === habit.id)!;
    expect(after.time_slot).toBe("evening");
    expect(after.next_due_date).not.toBe("2026-12-10");
  });

  it("删除习惯本体时保留其历史完成打卡记录", async () => {
    await useTxStore.getState().createTx({
      title: "保留历史习惯",
      category: "next_action",
      status: "active",
      repeat_rule: "daily",
      next_due_date: "2026-12-13",
    });
    const habit = useTxStore.getState().active.find((t) => t.title === "保留历史习惯")!;
    await useTxStore.getState().toggleComplete(habit.id);
    await useTxStore.getState().deleteTx(habit.id);

    expect(useTxStore.getState().active.some((t) => t.id === habit.id)).toBe(false);
    await useTxStore.getState().loadHistory();
    expect(useTxStore.getState().history.some((t) => t.title === "保留历史习惯")).toBe(true);
  });

  it("把 Project 最后一个未完成子任务拖到另一 Project 后，原父只剩已完成子任务时自动归档", async () => {
    await useTxStore.getState().createTx({ title: "项目A", category: "project", status: "active" });
    await useTxStore.getState().createTx({ title: "项目B", category: "project", status: "active" });
    const projA = useTxStore.getState().active.find((t) => t.title === "项目A")!;
    const projB = useTxStore.getState().active.find((t) => t.title === "项目B")!;
    await useTxStore.getState().addChild(projA.id, { title: "A1" });
    await useTxStore.getState().addChild(projA.id, { title: "A2" });
    await useTxStore.getState().addChild(projA.id, { title: "A3" });
    const kidsA = useTxStore.getState().active.filter((t) => t.parent_id === projA.id);
    await useTxStore.getState().toggleComplete(kidsA[0].id);
    await useTxStore.getState().toggleComplete(kidsA[1].id);

    // 把唯一未完成的 A3 拖去项目B
    await useTxStore.getState().updateTx(kidsA[2].id, { parent_id: projB.id });

    expect(useTxStore.getState().active.some((t) => t.id === projA.id)).toBe(false);
    expect(useTxStore.getState().active.some((t) => t.id === kidsA[2].id && t.parent_id === projB.id)).toBe(true);
    expect(useTxStore.getState().history.some((t) => t.id === projA.id)).toBe(true);
  });

  it("普通任务与 Project 子任务完成及整组自动归档后，无需手动 loadHistory 即同步刷新 history", async () => {
    await useTxStore.getState().createTx({
      title: "即时同步任务",
      category: "next_action",
      status: "active",
    });
    const normal = useTxStore.getState().active.find((t) => t.title === "即时同步任务")!;
    await useTxStore.getState().toggleComplete(normal.id);
    expect(useTxStore.getState().history.some((t) => t.id === normal.id)).toBe(true);

    await useTxStore.getState().createTx({
      title: "同步项目",
      category: "project",
      status: "active",
    });
    const proj = useTxStore.getState().active.find((t) => t.title === "同步项目")!;
    await useTxStore.getState().addChild(proj.id, { title: "子任务1" });
    await useTxStore.getState().addChild(proj.id, { title: "子任务2" });
    const kids = useTxStore.getState().active.filter((t) => t.parent_id === proj.id);

    await useTxStore.getState().toggleComplete(kids[0].id);
    expect(useTxStore.getState().history.some((t) => t.id === kids[0].id)).toBe(true);
    expect(useTxStore.getState().history.some((t) => t.id === proj.id)).toBe(false);

    await useTxStore.getState().toggleComplete(kids[1].id);
    expect(useTxStore.getState().history.some((t) => t.id === kids[1].id)).toBe(true);
    expect(useTxStore.getState().history.some((t) => t.id === proj.id)).toBe(true);
  });

  it("仅正向完成递增树动效触发键：普通任务与习惯均摇曳并脉冲氛围层，撤销与跳过不触发（ADR-0003）", async () => {
    const spy = vi.spyOn(toastMod, "showToast");
    try {
      // 1. 普通任务完成 → treePulseKey +1 且 treeAmbientPulseKey +1；撤销不递增
      await useTxStore.getState().createTx({
        title: "普通任务",
        category: "next_action",
        status: "active",
      });
      const normal = useTxStore.getState().active.find((t) => t.title === "普通任务")!;
      await useTxStore.getState().toggleComplete(normal.id);
      expect(useTxStore.getState().treePulseKey).toBe(1);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(1);

      const normalUndo = spy.mock.calls[spy.mock.calls.length - 1]?.[1]?.onClick;
      expect(normalUndo).toBeTypeOf("function");
      await normalUndo!();
      expect(useTxStore.getState().treePulseKey).toBe(1);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(1);

      // 2. Project 子任务逐一完成（含最后一项自动完结父项目）→ 每个子任务仅递增 1 次；重复点击已完子任务不递增
      await useTxStore.getState().createTx({
        title: "动效项目",
        category: "project",
        status: "active",
      });
      const proj = useTxStore.getState().active.find((t) => t.title === "动效项目")!;
      await useTxStore.getState().addChild(proj.id, { title: "子1" });
      await useTxStore.getState().addChild(proj.id, { title: "子2" });
      const kids = useTxStore.getState().active.filter((t) => t.parent_id === proj.id);

      await useTxStore.getState().toggleComplete(kids[0].id);
      expect(useTxStore.getState().treePulseKey).toBe(2);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(2);
      await useTxStore.getState().toggleComplete(kids[0].id);
      expect(useTxStore.getState().treePulseKey).toBe(2);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(2);

      await useTxStore.getState().toggleComplete(kids[1].id);
      expect(useTxStore.getState().treePulseKey).toBe(3);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(3);

      const projUndo = spy.mock.calls[spy.mock.calls.length - 1]?.[1]?.onClick;
      expect(projUndo).toBeTypeOf("function");
      await projUndo!();
      expect(useTxStore.getState().treePulseKey).toBe(3);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(3);

      // 3. 习惯首次与再次打卡均递增 treePulseKey 与 treeAmbientPulseKey；跳过与撤销不递增
      await useTxStore.getState().createTx({
        title: "喝水",
        category: "next_action",
        status: "active",
        repeat_rule: "daily",
        next_due_date: "2026-12-22",
      });
      const habit = useTxStore.getState().active.find((t) => t.title === "喝水")!;
      await useTxStore.getState().skipHabit(habit.id);
      expect(useTxStore.getState().treePulseKey).toBe(3);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(3);

      await useTxStore.getState().toggleComplete(habit.id);
      expect(useTxStore.getState().treePulseKey).toBe(4);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(4);

      await useTxStore.getState().toggleComplete(habit.id);
      expect(useTxStore.getState().treePulseKey).toBe(5);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(5);

      const habitUndo = spy.mock.calls[spy.mock.calls.length - 1]?.[1]?.onClick;
      expect(habitUndo).toBeTypeOf("function");
      await habitUndo!();
      expect(useTxStore.getState().treePulseKey).toBe(5);
      expect(useTxStore.getState().treeAmbientPulseKey).toBe(5);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("rolloverDay 跨零点自动更新（1.5.0）", () => {
  beforeEach(() => {
    useTxStore.setState({
      inbox: [],
      active: [],
      history: [],
      todayKey: "2026-12-22",
    });
  });

  it("跨天后更新 todayKey 并返回 true；同日再次调用直接短路返回 false", async () => {
    const loadActiveSpy = vi.spyOn(useTxStore.getState(), "loadActive");
    const changed = await useTxStore.getState().rolloverDay();
    expect(changed).toBe(true);
    expect(useTxStore.getState().todayKey).not.toBe("2026-12-22");
    expect(loadActiveSpy).toHaveBeenCalledTimes(1);

    const again = await useTxStore.getState().rolloverDay();
    expect(again).toBe(false);
    expect(loadActiveSpy).toHaveBeenCalledTimes(1);
    loadActiveSpy.mockRestore();
  });
});

describe("toggleHabitDay 近 7 天补勾与取消（1.5.0）", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T12:00:00"));
    useTxStore.setState({
      inbox: [],
      active: [],
      history: [],
      todayKey: "2026-12-23",
      treePulseKey: 0,
      treeAmbientPulseKey: 0,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("补勾往日写历史且不触发今日暖日脉冲，取消会删除记录", async () => {
    await useTxStore.getState().createTx({
      title: "记账",
      category: "next_action",
      repeat_rule: "daily",
      next_due_date: "2026-12-23",
    });
    const habit = useTxStore.getState().active.find((t) => t.title === "记账")!;

    const added = await useTxStore.getState().toggleHabitDay(habit.id, "2026-12-21");
    expect(added).toBe("added");
    expect(useTxStore.getState().history.some((r) => r.parent_id === habit.id)).toBe(true);
    expect(useTxStore.getState().treeAmbientPulseKey).toBe(0);
    expect(useTxStore.getState().treePulseKey).toBe(0);

    const removed = await useTxStore.getState().toggleHabitDay(habit.id, "2026-12-21");
    expect(removed).toBe("removed");
    expect(useTxStore.getState().history.some((r) => r.parent_id === habit.id)).toBe(false);
  });

  it("补勾今日触发摇曳与氛围脉冲并推进 next_due_date，取消今日会回退到期日", async () => {
    await useTxStore.getState().createTx({
      title: "早起",
      category: "next_action",
      repeat_rule: "daily",
      next_due_date: "2026-12-23",
    });
    const habit = useTxStore.getState().active.find((t) => t.title === "早起")!;

    const added = await useTxStore.getState().toggleHabitDay(habit.id, "2026-12-23");
    expect(added).toBe("added");
    expect(useTxStore.getState().treePulseKey).toBe(1);
    expect(useTxStore.getState().treeAmbientPulseKey).toBe(1);
    expect(useTxStore.getState().active.find((t) => t.id === habit.id)?.next_due_date).toBe("2026-12-24");

    const removed = await useTxStore.getState().toggleHabitDay(habit.id, "2026-12-23");
    expect(removed).toBe("removed");
    expect(useTxStore.getState().active.find((t) => t.id === habit.id)?.next_due_date).toBe("2026-12-23");
  });
});
