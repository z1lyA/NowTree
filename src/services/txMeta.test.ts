import { describe, it, expect } from "vitest";
import { sourceLabel, txMetaItems } from "./txMeta";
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

// 任意 Emoji / 旧符号（⚠ ⏱ 🔔 📅 等）都不应出现在 2.0 元信息文本里，由线性 SVG 图标代替。
const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{FE0F}]/u;

describe("sourceLabel", () => {
  it("来源短文案不带「来源：」前缀", () => {
    expect(sourceLabel(mk({ parent_id: 3 }))).toBe("Project");
    expect(sourceLabel(mk({ category: "waiting" }))).toBe("Waiting");
    expect(sourceLabel(mk({ category: "someday" }))).toBe("Someday");
  });

  it("Next 本身的事务没有来源", () => {
    expect(sourceLabel(mk({ category: "next_action" }))).toBeNull();
  });
});

describe("txMetaItems", () => {
  const now = new Date(2026, 5, 15, 12, 0, 0); // 2026-06-15 本地中午

  it("无期限、无提醒、不显示来源时为空（调用方据此不渲染第 2 行）", () => {
    expect(txMetaItems(mk({}), { showSource: true }, now)).toEqual([]);
  });

  it("按 期限 → 提醒 → 来源 的顺序输出纯语义文本", () => {
    const t = mk({
      category: "waiting",
      deadline_type: "date",
      deadline_date: "2026-06-20",
      reminder_time: "2026-06-18T09:30",
    });
    expect(txMetaItems(t, { showSource: true }, now)).toEqual([
      { kind: "deadline", text: "2026-06-20", overdue: false },
      { kind: "reminder", text: "2026-06-18 09:30" },
      { kind: "source", text: "Waiting" },
    ]);
  });

  it("逾期判定与 isDeadlineOverdue 口径一致：过了截止日且未完成才算逾期", () => {
    const overdue = mk({ deadline_type: "date", deadline_date: "2026-06-10" });
    expect(txMetaItems(overdue, {}, now)[0]).toEqual({
      kind: "deadline",
      text: "2026-06-10",
      overdue: true,
    });

    const sameDay = mk({ deadline_type: "date", deadline_date: "2026-06-15" });
    expect(txMetaItems(sameDay, {}, now)[0]).toMatchObject({ overdue: false });

    const doneLate = mk({ deadline_type: "date", deadline_date: "2026-06-10", status: "completed" });
    expect(txMetaItems(doneLate, {}, now)[0]).toMatchObject({ overdue: false });
  });

  it("相对期限沿用既有中文标签（与 deadlineText 口径一致）", () => {
    const t = mk({ deadline_type: "today", deadline_date: "2026-06-15" });
    expect(txMetaItems(t, {}, now)).toEqual([
      { kind: "deadline", text: "今日（6.15）", overdue: false },
    ]);
  });

  it("已逾期的相对期限按真实截止锚点日显示「已逾期（M.D）」", () => {
    const overdueToday = mk({ deadline_type: "today", deadline_date: "2026-06-14" });
    expect(txMetaItems(overdueToday, {}, now)).toEqual([
      { kind: "deadline", text: "已逾期（6.14）", overdue: true },
    ]);

    const overdueWeek = mk({ deadline_type: "week", deadline_date: "2026-06-07" });
    expect(txMetaItems(overdueWeek, {}, now)).toEqual([
      { kind: "deadline", text: "已逾期（6.7）", overdue: true },
    ]);

    const overdueMonth = mk({ deadline_type: "month", deadline_date: "2026-05-31" });
    expect(txMetaItems(overdueMonth, {}, now)).toEqual([
      { kind: "deadline", text: "已逾期（5.31）", overdue: true },
    ]);

    // 旧数据 deadline_date 为空时回退创建时刻
    const legacyToday = mk({
      deadline_type: "today",
      deadline_date: null,
      created_time: new Date(2026, 5, 10, 9, 0, 0).toISOString(),
    });
    expect(txMetaItems(legacyToday, {}, now)).toEqual([
      { kind: "deadline", text: "已逾期（6.10）", overdue: true },
    ]);
  });

  it("已完成的相对期限固化为真实锚点日期 YYYY-MM-DD（不随今天漂移）", () => {
    const doneToday = mk({
      status: "completed",
      deadline_type: "today",
      deadline_date: "2026-06-10",
    });
    expect(txMetaItems(doneToday, {}, now)).toEqual([
      { kind: "deadline", text: "2026-06-10", overdue: false },
    ]);

    const doneLegacy = mk({
      status: "completed",
      deadline_type: "today",
      deadline_date: null,
      created_time: new Date(2026, 5, 8, 9, 0, 0).toISOString(),
    });
    expect(txMetaItems(doneLegacy, {}, now)).toEqual([
      { kind: "deadline", text: "2026-06-08", overdue: false },
    ]);

    const doneWeek = mk({
      status: "completed",
      deadline_type: "week",
      deadline_date: "2026-06-03",
    });
    expect(txMetaItems(doneWeek, {}, now)).toEqual([
      { kind: "deadline", text: "2026-06-07", overdue: false },
    ]);
  });

  it("showMeta=false 时隐藏期限与提醒，仍可显示来源", () => {
    const t = mk({ parent_id: 9, deadline_type: "today", reminder_time: "2026-06-15T08:00" });
    expect(txMetaItems(t, { showMeta: false, showSource: true }, now)).toEqual([
      { kind: "source", text: "Project" },
    ]);
  });

  it("默认不显示来源（与旧 TxMain 的 showSource=false 一致）", () => {
    const t = mk({ category: "someday" });
    expect(txMetaItems(t, {}, now)).toEqual([]);
  });

  it("所有元信息文本都不含 Emoji 与「来源：」前缀", () => {
    const t = mk({
      parent_id: 2,
      deadline_type: "date",
      deadline_date: "2026-06-01",
      reminder_time: "2026-06-02T10:00",
    });
    for (const item of txMetaItems(t, { showSource: true }, now)) {
      expect(item.text).not.toMatch(EMOJI_RE);
      expect(item.text).not.toContain("来源");
      expect(item.text).not.toContain("注意");
    }
  });
});
