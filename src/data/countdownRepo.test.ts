import { describe, it, expect, beforeEach } from "vitest";
import { MemoryCountdownRepository, mergeBackupCountdowns } from "./memoryCountdownRepo";

describe("MemoryCountdownRepository 契约测试（1.8.0）", () => {
  let repo: MemoryCountdownRepository;

  beforeEach(() => {
    repo = new MemoryCountdownRepository();
  });

  it("支持增删改查、校验与置顶/排序持久化", async () => {
    const a = await repo.create({
      title: "妈妈生日",
      target_date: "1972-01-18",
      mode: "countdown",
      repeat_type: "yearly",
      category: "birthday",
    });
    const b = await repo.create({
      title: "研究生复试",
      target_date: "2027-03-20",
      mode: "countdown",
      repeat_type: "none",
      category: "exam",
    });
    expect(a.sync_id).toBeTruthy();
    expect(b.order_index).toBeGreaterThan(a.order_index ?? -1);

    await expect(
      repo.create({ title: "坏日期", target_date: "2026-02-29" }),
    ).rejects.toThrow();

    await repo.update(b.id, { pinned: 1 });
    await repo.reorder([{ id: a.id, order_index: 5 }]);
    const listed = await repo.list();
    expect(listed.map((x) => x.id)).toEqual([b.id, a.id]);
    expect(listed[1].order_index).toBe(5);
  });

  it("物理删除后按原 id 与原始字段完整撤销恢复", async () => {
    const item = await repo.create({
      title: "搬家纪念",
      note: "旧备注",
      target_date: "2025-07-21",
      mode: "countup",
      repeat_type: "yearly",
      category: "anniversary",
    });
    const cleared = await repo.update(item.id, { clear_note: true });
    expect(cleared.note).toBeNull();

    const snap = await repo.hardDelete(item.id);
    expect(snap?.id).toBe(item.id);
    expect(await repo.list()).toEqual([]);

    await repo.restore(snap!);
    const after = await repo.list();
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(item.id);
    expect(after[0].sync_id).toBe(item.sync_id);
    expect(after[0].created_time).toBe(item.created_time);
  });

  it("删除标签批量迁移到 other，且兼容缺少 countdowns 字段的旧版备份", async () => {
    const c1 = await repo.create({
      title: "房租",
      target_date: "2027-01-31",
      category: "账单",
    });
    const c2 = await repo.create({
      title: "生日",
      target_date: "2027-05-01",
      category: "birthday",
    });

    const changed = await repo.reassignCategory("账单", "other");
    expect(changed).toBe(1);
    expect((await repo.list()).find((x) => x.id === c1.id)?.category).toBe("other");
    expect((await repo.list()).find((x) => x.id === c2.id)?.category).toBe("birthday");

    // 旧版备份缺少 countdowns（传入 undefined）：不报错、不误删现有数据
    repo.importBackup(undefined);
    expect(await repo.list()).toHaveLength(2);

    // 新版备份包含合法倒数日：正常合并
    const existing = await repo.list();
    const merged = mergeBackupCountdowns(existing, [
      {
        ...c1,
        id: 99,
        sync_id: "cd-99",
        title: "导入项目",
        target_date: "2027-09-01",
      },
    ]);
    expect(merged.map((x) => x.id)).toContain(99);
    expect(merged).toHaveLength(3);

    // 新版备份含非法日期时整体抛错
    expect(() =>
      mergeBackupCountdowns(existing, [
        { ...c1, id: 100, target_date: "2026-04-31" },
      ]),
    ).toThrow();
  });

  it("校验提醒参数，并在修改目标日或提醒配置后自动重置 remind_last_key", async () => {
    await expect(
      repo.create({
        title: "坏提前天数",
        target_date: "2027-01-10",
        remind_days_before: 2,
        remind_time: "09:00",
      }),
    ).rejects.toThrow();
    await expect(
      repo.create({
        title: "坏时刻",
        target_date: "2027-01-10",
        remind_days_before: 1,
        remind_time: "25:00",
      }),
    ).rejects.toThrow();

    const item = await repo.create({
      title: "考试",
      target_date: "2027-01-10",
      remind_days_before: 3,
    });
    expect(item.remind_time).toBe("09:00");

    const acked = await repo.update(item.id, { remind_last_key: "2027-01-10" });
    expect(acked.remind_last_key).toBe("2027-01-10");

    // 仅改备注保留周期锚点键
    const noted = await repo.update(item.id, { note: "带证件" });
    expect(noted.remind_last_key).toBe("2027-01-10");

    // 改目标日期自动清空周期锚点键
    const moved = await repo.update(item.id, { target_date: "2027-01-15" });
    expect(moved.remind_last_key).toBeNull();

    // 再次确认后改提醒时刻同样清空
    await repo.update(item.id, { remind_last_key: "2027-01-15" });
    const retimed = await repo.update(item.id, { remind_time: "20:00" });
    expect(retimed.remind_last_key).toBeNull();

    // 关闭提醒同步清空时刻
    const cleared = await repo.update(item.id, { clear_remind_days_before: true });
    expect(cleared.remind_days_before).toBeNull();
    expect(cleared.remind_time).toBeNull();
  });
});
