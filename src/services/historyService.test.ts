import { describe, it, expect } from "vitest";
import type { Transaction } from "../types/transaction";
import {
  filterHistory,
  groupHistoryByDay,
  formatChronicleMarkdown,
  historyCategoryLabel,
  chronicleDefaultFileName,
} from "./historyService";

function mkTx(partial: Partial<Transaction> & { id: number; title: string }): Transaction {
  return {
    note: null,
    category: "next_action",
    status: "completed",
    deadline_type: "none",
    deadline_date: null,
    priority: 1,
    created_time: "2026-12-01T08:00:00.000Z",
    completed_time: "2026-12-04T10:00:00.000Z",
    updated_time: "2026-12-04T10:00:00.000Z",
    parent_id: null,
    show_in_next: false,
    wait_auto_next: false,
    deleted: false,
    order_index: null,
    reminder_time: null,
    reminder_done: 0,
    time_slot: "none",
    sync_id: null,
    deleted_at: null,
    archived_at: null,
    repeat_rule: null,
    next_due_date: null,
    repeat_skips: null,
    next_order_index: null,
    converted_at: null,
    ...partial,
  };
}

describe("historyService（1.1.11）", () => {
  const now = new Date(2026, 11, 4, 20, 0, 0); // 2026-12-04 20:00 本地

  it("时间范围：默认最近 30 天过滤掉更早记录，切今年后包含全年", () => {
    const recent = mkTx({
      id: 1,
      title: "近期任务",
      completed_time: new Date(2026, 11, 2, 14, 30).toISOString(),
    });
    const earlierThisYear = mkTx({
      id: 2,
      title: "今年三月任务",
      completed_time: new Date(2026, 2, 15, 9, 0).toISOString(),
    });
    const lastYear = mkTx({
      id: 3,
      title: "去年任务",
      completed_time: new Date(2025, 11, 20, 9, 0).toISOString(),
    });

    const d30 = filterHistory([recent, earlierThisYear, lastYear], {
      range: "30d",
      includeHabits: false,
      query: "",
      now,
    });
    expect(d30.map((t) => t.id)).toEqual([1]);

    const yr = filterHistory([recent, earlierThisYear, lastYear], {
      range: "year",
      includeHabits: false,
      query: "",
      now,
    });
    expect(yr.map((t) => t.id)).toEqual([1, 2]);
  });

  it("包含习惯开关默认过滤 habit 记录，打开后展示", () => {
    const normal = mkTx({ id: 1, title: "写周报", completed_time: now.toISOString() });
    const habit = mkTx({
      id: 2,
      title: "晨跑",
      category: "habit" as unknown as Transaction["category"],
      completed_time: now.toISOString(),
    });

    expect(
      filterHistory([normal, habit], { range: "30d", includeHabits: false, query: "", now }).map(
        (t) => t.id,
      ),
    ).toEqual([1]);

    expect(
      filterHistory([normal, habit], { range: "30d", includeHabits: true, query: "", now }).map(
        (t) => t.id,
      ),
    ).toEqual([2, 1]);
  });

  it("标题模糊搜索大小写不敏感", () => {
    const a = mkTx({ id: 1, title: "Fix Tauri Build", completed_time: now.toISOString() });
    const b = mkTx({ id: 2, title: "买菜", completed_time: now.toISOString() });

    const res = filterHistory([a, b], { range: "30d", includeHabits: false, query: "tauri", now });
    expect(res.map((t) => t.id)).toEqual([1]);
  });

  it("按天分组且最新在上，子任务统一显示 Project 类别名", () => {
    const t1 = mkTx({
      id: 1,
      title: "项目子任务",
      category: "next_action",
      parent_id: 99,
      completed_time: new Date(2026, 11, 4, 19, 12).toISOString(),
    });
    const t2 = mkTx({
      id: 2,
      title: "等待回复",
      category: "waiting",
      completed_time: new Date(2026, 11, 4, 9, 5).toISOString(),
    });
    const t3 = mkTx({
      id: 3,
      title: "前天任务",
      category: "someday",
      completed_time: new Date(2026, 11, 2, 14, 30).toISOString(),
    });

    const groups = groupHistoryByDay([t1, t2, t3]);
    expect(groups.length).toBe(2);
    expect(groups[0].headerText).toBe("12 月 4 日 · 2 件");
    expect(groups[0].items[0].timeText).toBe("19:12");
    expect(groups[0].items[0].categoryText).toBe("Project");
    expect(groups[0].items[1].timeText).toBe("09:05");
    expect(groups[0].items[1].categoryText).toBe("Waiting for");
    expect(groups[1].headerText).toBe("12 月 2 日 · 1 件");
    expect(historyCategoryLabel(t1)).toBe("Project");
  });

  it("导出年表按月份分节，格式为 MM-DD · HH:mm · 标题", () => {
    const dec = mkTx({
      id: 1,
      title: "发版 1.1.11",
      completed_time: new Date(2026, 11, 4, 19, 5).toISOString(),
    });
    const nov = mkTx({
      id: 2,
      title: "完成地基加固",
      completed_time: new Date(2026, 10, 28, 8, 30).toISOString(),
    });

    const md = formatChronicleMarkdown([nov, dec], "year", now);
    expect(md).toContain("# NowTree 年表（2026 年）");
    expect(md).toContain("## 2026 年 12 月");
    expect(md).toContain("- 12-04 · 19:05 · 发版 1.1.11");
    expect(md).toContain("## 2026 年 11 月");
    expect(md).toContain("- 11-28 · 08:30 · 完成地基加固");
    expect(md.indexOf("## 2026 年 12 月")).toBeLessThan(md.indexOf("## 2026 年 11 月"));
    expect(chronicleDefaultFileName("year", now)).toBe("nowtree-history-2026.md");
    expect(chronicleDefaultFileName("30d", now)).toBe("nowtree-history-30d.md");
  });
});
