// 1.1.11：历史记录的纯业务逻辑层（过滤、按天分组、类别标签、年表 Markdown 生成）。
// 全部为无副作用纯函数，便于单测与 1.4.0 Stats 复用。
import { CATEGORY_LABELS, type Transaction } from "../types/transaction";

export type HistoryRange = "30d" | "year";

export interface HistoryFilterOptions {
  range: HistoryRange;
  includeHabits: boolean;
  query: string;
  now?: Date;
}

export interface HistoryRowItem {
  tx: Transaction;
  timeText: string; // HH:mm
  categoryText: string; // 类别名（子任务统一显示 Project）
}

export interface HistoryDayGroup {
  dayKey: string; // YYYY-MM-DD（本地日期）
  headerText: string; // 如 "12 月 2 日 · 7 件"
  items: HistoryRowItem[];
}

// 判定一条历史记录是否属于习惯。
// 1.3.0：凡带 repeat_rule 的打卡/完成记录均属习惯（同时兼容旧版残留 category='habit'）。
export function isHabitRecord(t: Transaction): boolean {
  return Boolean(t.repeat_rule) || (t.category as string | null) === "habit";
}

// 取历史记录用于归类与排序的时间（优先 completed_time，缺失依次回退 updated_time / created_time）。
export function historyTimestampOf(t: Transaction): Date {
  const raw = t.completed_time ?? t.updated_time ?? t.created_time;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? new Date(t.created_time) : d;
}

// 历史行显示的类别名：按用户确认（Q11），即使是 Project 子任务也统一显示 "Project"。
export function historyCategoryLabel(t: Transaction): string {
  if (isHabitRecord(t)) return "习惯";
  if (t.parent_id != null) return CATEGORY_LABELS.project;
  if (t.category && t.category in CATEGORY_LABELS) {
    return CATEGORY_LABELS[t.category];
  }
  return "Inbox";
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatTimeHHMM(d: Date): string {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

// 按时间范围、习惯开关与搜索词过滤历史记录（结果按完成时间倒序）。
export function filterHistory(
  rows: Transaction[],
  opts: HistoryFilterOptions,
): Transaction[] {
  const now = opts.now ?? new Date();
  const q = opts.query.trim().toLowerCase();

  // 计算时间下界（本地 00:00:00）
  const start =
    opts.range === "year"
      ? new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0)
      : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
  const startMs = start.getTime();

  return rows
    .filter((t) => {
      if (t.deleted || t.status !== "completed") return false;
      if (!opts.includeHabits && isHabitRecord(t)) return false;
      const ts = historyTimestampOf(t).getTime();
      if (ts < startMs) return false;
      if (q && !t.title.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => {
      const diff = historyTimestampOf(b).getTime() - historyTimestampOf(a).getTime();
      return diff !== 0 ? diff : b.id - a.id;
    });
}

// 按本地日期分组（最新在上），每天一行标题「M 月 D 日 · N 件」。
export function groupHistoryByDay(rows: Transaction[]): HistoryDayGroup[] {
  const groups = new Map<string, { date: Date; items: HistoryRowItem[] }>();

  for (const tx of rows) {
    const d = historyTimestampOf(tx);
    const key = localDayKey(d);
    let g = groups.get(key);
    if (!g) {
      g = { date: d, items: [] };
      groups.set(key, g);
    }
    g.items.push({
      tx,
      timeText: formatTimeHHMM(d),
      categoryText: historyCategoryLabel(tx),
    });
  }

  return [...groups.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([dayKey, { date, items }]) => ({
      dayKey,
      headerText: `${date.getMonth() + 1} 月 ${date.getDate()} 日 · ${items.length} 件`,
      items,
    }));
}

// 导出年表 Markdown：按月份分节，最新月在上，每行「- MM-DD · HH:mm · 标题」。
export function formatChronicleMarkdown(
  rows: Transaction[],
  range: HistoryRange,
  now: Date = new Date(),
): string {
  const title =
    range === "year"
      ? `# NowTree 年表（${now.getFullYear()} 年）`
      : `# NowTree 年表（最近 30 天）`;

  if (rows.length === 0) {
    return `${title}\n\n暂无完成记录。\n`;
  }

  // 先确保按完成时间倒序
  const sorted = [...rows].sort((a, b) => {
    const diff = historyTimestampOf(b).getTime() - historyTimestampOf(a).getTime();
    return diff !== 0 ? diff : b.id - a.id;
  });

  const months = new Map<string, { heading: string; lines: string[] }>();
  for (const tx of sorted) {
    const d = historyTimestampOf(tx);
    const ymKey = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
    let m = months.get(ymKey);
    if (!m) {
      m = {
        heading: `## ${d.getFullYear()} 年 ${d.getMonth() + 1} 月`,
        lines: [],
      };
      months.set(ymKey, m);
    }
    const mmdd = `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const hhmm = formatTimeHHMM(d);
    m.lines.push(`- ${mmdd} · ${hhmm} · ${tx.title}`);
  }

  const sections = [...months.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : -1))
    .map(([, sec]) => `${sec.heading}\n\n${sec.lines.join("\n")}`);

  return `${title}\n\n${sections.join("\n\n")}\n`;
}

export function chronicleDefaultFileName(range: HistoryRange, now: Date = new Date()): string {
  return range === "year"
    ? `nowtree-history-${now.getFullYear()}.md`
    : `nowtree-history-30d.md`;
}
