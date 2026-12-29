// 1.7.0：Stats 第 1 页与月度树详情弹窗共享的图表原语（零重复 JSX、统一四色分类色板）。
import type { CSSProperties } from "react";
import type { MonthCategoryCounts, MonthMomComparison, MonthTreeReport } from "../../services/monthReportService";
import type { SlotBounds } from "../../utils/slotBounds";
import type { PopoverTarget } from "./HeatPopover";

export function fmtMomText(mom: MonthMomComparison): string {
  const scope = mom.isSamePeriod ? "较上月同期" : "较上月";
  if (mom.diff === 0) return `持平 ${scope}`;
  const arrow = mom.diff > 0 ? "↑" : "↓";
  if (mom.pct !== null) return `${arrow} ${Math.abs(mom.pct)}% ${scope}`;
  return `${arrow} ${mom.diff > 0 ? "+" : ""}${mom.diff} 件 ${scope}`;
}

export const SLOT_COLORS: Record<"morning" | "noon" | "evening" | "rest", string> = {
  morning: "var(--slot-morning)",
  noon: "var(--slot-noon)",
  evening: "var(--slot-evening)",
  rest: "var(--text-faint)",
};

/** 分类构成四色（清晰区分，全站走主题变量）：Next 青绿 / Project 靛紫 / Waiting 琥珀 / Someday 柔灰。 */
export const CATEGORY_COLORS = {
  next: "var(--accent)",
  project: "var(--slot-evening)",
  waiting: "var(--slot-morning)",
  someday: "var(--text-faint)",
  other: "var(--text-muted)",
} as const;

const pad2 = (n: number) => String(n).padStart(2, "0");

export function CategoryBreakdown({
  categories,
  total,
  habitCount,
  habitActiveDays,
}: {
  categories: MonthCategoryCounts;
  total: number;
  habitCount: number;
  habitActiveDays: number;
}) {
  const sum = Math.max(1, total);
  const segments: { key: string; label: string; count: number; color: string; extra?: string }[] = [
    { key: "next", label: "Next", count: categories.next, color: CATEGORY_COLORS.next },
    {
      key: "project",
      label: "Project",
      count: categories.project,
      color: CATEGORY_COLORS.project,
      extra: categories.completedProjects > 0 ? `含${categories.completedProjects}项目` : undefined,
    },
    { key: "waiting", label: "Waiting", count: categories.waiting, color: CATEGORY_COLORS.waiting },
    { key: "someday", label: "Someday", count: categories.someday, color: CATEGORY_COLORS.someday },
    ...(categories.other > 0
      ? [{ key: "other", label: "其他", count: categories.other, color: CATEGORY_COLORS.other }]
      : []),
  ];

  return (
    <div className="td-cat-block">
      <div className="td-kicker">
        <span>分类构成（防父子双计）</span>
        <span className="td-habit-note num">
          {habitCount > 0 ? `习惯打卡 ${habitCount} 次 · ${habitActiveDays} 天（独立）` : "本月无习惯打卡"}
        </span>
      </div>
      <div className="td-cat-bar" role="presentation">
        {total > 0 &&
          segments
            .filter((s) => s.count > 0)
            .map((s) => (
              <span key={s.key} style={{ width: `${(s.count / sum) * 100}%`, background: s.color }} />
            ))}
      </div>
      <div className="td-cat-legend num">
        {segments.map((s) => (
          <span key={s.key} className="td-cat-item">
            <i className="td-dot" style={{ background: s.color }} />
            <span>
              {s.label} <strong>{s.count}</strong>
              {s.extra ? ` (${s.extra})` : ""}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function MonthHourChart({
  report,
  slotBounds,
  keyPrefix,
  activeKey,
  onPick,
  onHover,
  onLeave,
}: {
  report: MonthTreeReport;
  slotBounds: SlotBounds;
  keyPrefix: string;
  activeKey: string | null;
  onPick: (t: PopoverTarget) => void;
  onHover: (t: PopoverTarget, x: number, y: number) => void;
  onLeave: () => void;
}) {
  const maxHour = Math.max(1, ...report.hourBins.map((b) => b.count));
  const meanPct = report.heatTotal > 0 ? Math.min(86, (report.hourMean / maxHour) * 100) : 0;

  const showTick = (hour: number, isRest: boolean) =>
    isRest ||
    hour === slotBounds.morningStart ||
    hour === 10 ||
    hour === slotBounds.noonStart ||
    hour === slotBounds.eveningStart ||
    hour === 23;

  return (
    <div className="td-card td-hour-card">
      <div className="td-kicker">
        <span>时段节奏</span>
        <span className="td-kicker-sub num">
          {report.peakSlot
            ? `高峰：${report.peakSlot.label}间（${report.peakSlot.pct}%） · 均值 ${report.hourMean.toFixed(1)}/h · 非零时中位 ${report.hourMedianActive}`
            : "暂无记录"}
        </span>
      </div>

      <div className="td-slot-bar" role="presentation">
        {report.heatTotal > 0 &&
          report.slotShare
            .filter((s) => s.count > 0)
            .map((s) => (
              <span
                key={s.slot}
                style={{ width: `${(s.count / report.heatTotal) * 100}%`, background: SLOT_COLORS[s.slot] }}
              />
            ))}
      </div>
      <div className="td-slot-legend num">
        {report.slotShare.map((s) => (
          <span key={s.slot}>
            {s.label} {s.pct}%
          </span>
        ))}
      </div>

      <div className="td-hour-chart">
        {report.heatTotal > 0 && (
          <div className="td-avg-line" style={{ bottom: `${meanPct}%` }} aria-hidden="true" />
        )}
        <div className="td-hour-bars" style={{ "--hour-cols": report.hourBins.length } as CSSProperties}>
          {report.hourBins.map((b) => {
            const slot = b.isRest
              ? "rest"
              : b.startHour < slotBounds.noonStart
                ? "morning"
                : b.startHour < slotBounds.eveningStart
                  ? "noon"
                  : "evening";
            const pct = b.count > 0 ? Math.max(6, (b.count / maxHour) * 100) : 0;
            const rangeLabel = `${pad2(b.startHour)}:00–${pad2(b.endHour % 24)}:00`;
            const title =
              b.count > 0
                ? `${rangeLabel} · 累计 ${b.count} 件 · 出现 ${b.activeDays} 天 · 活跃日均 ${b.activeDayAvg.toFixed(2)} · 有记录日中位 ${b.medianActiveDay}`
                : `${rangeLabel} · 0 件`;
            const key = `${keyPrefix}-hour-${b.startHour}`;
            const buildTarget = (el: HTMLElement): PopoverTarget => ({
              key,
              anchor: el.getBoundingClientRect(),
              title: `${report.monthKey} ${rangeLabel} · ${b.count} 条`,
              items: b.items,
            });
            return (
              <button
                key={key}
                type="button"
                className={`td-hour-col${activeKey === key ? " is-active" : ""}`}
                title={title}
                aria-label={title}
                disabled={b.count === 0}
                onMouseEnter={(e) => onHover(buildTarget(e.currentTarget), e.clientX, e.clientY)}
                onMouseLeave={onLeave}
                onClick={(e) => onPick(buildTarget(e.currentTarget))}
              >
                <span
                  className={`td-hour-fill${b.count === 0 ? " is-empty" : ""}`}
                  style={{
                    height: b.count > 0 ? `${pct}%` : "2px",
                    background: b.count > 0 ? SLOT_COLORS[slot] : undefined,
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>
      <div className="td-hour-ticks num" style={{ "--hour-cols": report.hourBins.length } as CSSProperties}>
        {report.hourBins.map((b) => (
          <span key={`tk-${b.startHour}`}>
            {showTick(b.startHour, b.isRest) ? (b.isRest ? "休" : b.startHour) : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

export function MonthWeekdayChart({ report }: { report: MonthTreeReport }) {
  const maxWeek = Math.max(1, ...report.weekdays.map((w) => w.count));
  return (
    <div className="td-card td-wk-card">
      <div className="td-kicker">
        <span>星期节奏</span>
        <span className="td-kicker-sub num">
          {report.peakWeekday ? `峰值：${report.peakWeekday.label}（${report.peakWeekday.count} 件）` : "暂无记录"}
        </span>
      </div>
      <div className="td-wk-grid">
        {report.weekdays.map((w) => {
          const isPeak = report.peakWeekday !== null && w.count === report.peakWeekday.count && w.count > 0;
          const pct = w.count > 0 ? Math.max(10, (w.count / maxWeek) * 100) : 0;
          return (
            <div key={w.weekday} className="td-wk-col">
              <span className="td-wk-val num">{w.count > 0 ? w.count : ""}</span>
              <div className="td-wk-track">
                <span
                  className={`td-wk-fill${isPeak ? " is-peak" : ""}${w.count === 0 ? " is-empty" : ""}`}
                  style={{ height: w.count > 0 ? `${pct}%` : "2px" }}
                />
              </div>
              <span className={`td-wk-lbl${isPeak ? " is-peak" : ""}`}>{w.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
