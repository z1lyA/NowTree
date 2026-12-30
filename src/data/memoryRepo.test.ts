import { describe, it, expect, beforeEach } from "vitest";
import { MemoryTransactionRepository } from "./memoryRepo";
import type { Transaction } from "../types/transaction";

function mk(
  repo: MemoryTransactionRepository,
  title: string,
  parentId: number | null = null,
): Promise<Transaction> {
  return repo.create({ title, parent_id: parentId, status: "active", category: parentId ? "next_action" : "project" });
}

describe("MemoryTransactionRepository 物理删除与快照恢复（1.1.11）", () => {
  let repo: MemoryTransactionRepository;
  let root: Transaction;
  let child: Transaction;
  let grandchild: Transaction;
  let leaf: Transaction;

  beforeEach(async () => {
    repo = new MemoryTransactionRepository();
    root = await mk(repo, "项目A");
    child = await mk(repo, "子1", root.id);
    grandchild = await mk(repo, "孙1", child.id);
    leaf = await mk(repo, "叶1", root.id);
  });

  it("物理删除父项 → 整棵子树移除并返回父在前子在后的快照，撤销按原 id 完整插回", async () => {
    const snapshots = await repo.hardDelete(root.id);
    expect(snapshots.map((t) => t.id)).toEqual([root.id, child.id, leaf.id, grandchild.id]);
    expect((await repo.list({})).length).toBe(0);

    await repo.restoreSnapshots(snapshots);
    const active = await repo.list({});
    expect(active.map((t) => t.id).sort((a, b) => a - b)).toEqual(
      [root.id, child.id, grandchild.id, leaf.id].sort((a, b) => a - b),
    );
    expect(active.find((t) => t.id === grandchild.id)?.parent_id).toBe(child.id);
  });

  it("物理删除叶子子项不会连累父项目", async () => {
    const snapshots = await repo.hardDelete(leaf.id);
    expect(snapshots.map((t) => t.id)).toEqual([leaf.id]);
    const active = (await repo.list({})).map((t) => t.id).sort((a, b) => a - b);
    expect(active).toEqual([root.id, child.id, grandchild.id].sort((a, b) => a - b));
  });

  it("归档移出工作视图但留在历史中，撤销归档回到工作视图", async () => {
    await repo.update(leaf.id, { status: "completed", completed_time: "2026-12-04T10:00:00.000Z" });
    await repo.archiveMany([leaf.id], "2026-12-04T11:00:00.000Z");

    expect((await repo.list({})).some((t) => t.id === leaf.id)).toBe(false);
    const hist = await repo.listHistory();
    expect(hist.some((t) => t.id === leaf.id)).toBe(true);

    await repo.unarchiveMany([leaf.id]);
    expect((await repo.list({})).some((t) => t.id === leaf.id)).toBe(true);
  });
});

describe("MemoryTransactionRepository A3 引用相等修复（1.0.1）", () => {
  let repo: MemoryTransactionRepository;
  let t: Transaction;

  beforeEach(async () => {
    repo = new MemoryTransactionRepository();
    t = await repo.create({ title: "原事务", note: "旧备注" });
  });

  it("update 返回新引用，且不污染旧引用", async () => {
    const before = t;
    const updated = await repo.update(t.id, { note: "新备注" });
    expect(updated).not.toBe(before);
    expect(before.note).toBe("旧备注");
    expect(updated.note).toBe("新备注");
    expect(updated.id).toBe(t.id);
    expect(updated.updated_time).toBeTruthy();
  });

  it("convertFromInbox 返回新引用，旧引用保持 inbox 状态", async () => {
    const inbox = await repo.create({ title: "灵感", status: "inbox" });
    const before = inbox;
    const converted = await repo.convertFromInbox(inbox.id, {
      title: "正式事务",
      category: "next_action",
    });
    expect(converted).not.toBe(before);
    expect(converted.status).toBe("active");
    expect(before.status).toBe("inbox");
    expect(converted.id).toBe(inbox.id);
  });

  it("convertFromInbox 写入 converted_at，而直接新建的事务保持 null", async () => {
    const inbox = await repo.create({ title: "灵感", status: "inbox" });
    expect(inbox.converted_at).toBeNull();
    const converted = await repo.convertFromInbox(inbox.id, {
      title: "灵感",
      category: "waiting",
    });
    expect(converted.converted_at).toBeTruthy();
    expect(converted.converted_at).toBe(converted.updated_time);
    const direct = await repo.create({ title: "直接建的", status: "active", category: "next_action" });
    expect(direct.converted_at).toBeNull();
  });

  it("clear_completed=true 时显式清空 completed_time 并保留 active 状态", async () => {
    const done = await repo.update(t.id, {
      status: "completed",
      completed_time: "2026-11-25T10:00:00.000Z",
    });
    expect(done.completed_time).toBeTruthy();

    const reopened = await repo.update(t.id, {
      status: "active",
      clear_completed: true,
    });
    expect(reopened.status).toBe("active");
    expect(reopened.completed_time).toBeNull();
  });

  it("clear_deadline_date=true 时显式清空 deadline_date", async () => {
    const deferred = await repo.update(t.id, {
      deadline_type: "tomorrow",
      deadline_date: "2026-12-31",
    });
    expect(deferred.deadline_date).toBe("2026-12-31");

    const restored = await repo.update(t.id, {
      deadline_type: "today",
      clear_deadline_date: true,
    });
    expect(restored.deadline_type).toBe("today");
    expect(restored.deadline_date).toBeNull();
  });
});
