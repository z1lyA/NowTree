import { describe, it, expect, beforeEach } from "vitest";
import { useTxStore } from "./useTxStore";
import { mergeSnapshotsForRestore } from "../services/transactionService";

describe("useTxStore 物理删除、快照撤销、归档与 Project 联动（1.1.11）", () => {
  beforeEach(() => {
    useTxStore.setState({
      inbox: [],
      active: [],
      history: [],
      loading: false,
      error: null,
      dragActive: false,
      dragOnTrash: false,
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

  it("Project 子任务全部勾完即时自动完成父壳，取消勾选子任务即时退回 active", async () => {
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

    await useTxStore.getState().toggleComplete(kids[1].id);
    const parentDone = useTxStore.getState().active.find((t) => t.id === parent.id)!;
    expect(parentDone.status).toBe("completed");
    expect(parentDone.completed_time).toBeTruthy();

    // 取消勾选其中一个子任务 → 父退回 active
    await useTxStore.getState().toggleComplete(kids[0].id);
    const parentReopened = useTxStore.getState().active.find((t) => t.id === parent.id)!;
    expect(parentReopened.status).toBe("active");
    expect(parentReopened.completed_time).toBeNull();
  });

  it("归档移出工作视图但保留在历史中，撤销归档恢复回工作视图", async () => {
    await useTxStore.getState().createTx({
      title: "待归档任务",
      category: "next_action",
      status: "active",
    });
    const tx = useTxStore.getState().active.find((t) => t.title === "待归档任务")!;
    await useTxStore.getState().toggleComplete(tx.id);

    await useTxStore.getState().archiveIds([tx.id]);
    expect(useTxStore.getState().active.some((t) => t.id === tx.id)).toBe(false);

    await useTxStore.getState().loadHistory();
    expect(useTxStore.getState().history.some((t) => t.id === tx.id)).toBe(true);

    await useTxStore.getState().unarchiveIds([tx.id]);
    expect(useTxStore.getState().active.some((t) => t.id === tx.id)).toBe(true);
  });
});
