// 1.7.0：可复用月/年完成热力日历卡（Stats 第 1 页与 TreeDetailModal 共享同一套视觉与底注）。
import type { Transaction } from "../../types/transaction";
import type { MonthTreeReport } from "../../services/monthReportService";
import SegmentedControl from "../common/SegmentedControl";
import MonthGrid from "./MonthGrid";
import type { PopoverTarget } from "./HeatPopover";

export type CalendarMode = "month" | "year";

export interface CalendarCardProps {
  year: number;
  month0: number;
  mode?: CalendarMode;
  allowYearMode?: boolean;
  canPrev?: boolean;
  canNext?: boolean;
  buckets: Map<string, Transaction[]>;
  todayKey: string;
  includeHabits: boolean;
  report: MonthTreeReport;
  activeKey: string | null;
  onStep?: (delta: number) => void;
  onResetCurrent?: () => void;
  onChangeMode?: (next: CalendarMode) => void;
  onPickYearMonth?: (month0: number) => void;
  onPick: (t: PopoverTarget) => void;
  onHover: (t: PopoverTarget, x: number, y: number) => void;
  onLeave: () => void;
  className?: string;
}

export default function CalendarCard({
  year,
  month0,
  mode = "month",
  allowYearMode = false,
  canPrev = false,
  canNext = false,
  buckets,
  todayKey,
  includeHabits,
  report,
  activeKey,
  onStep,
  onResetCurrent,
  onChangeMode,
  onPickYearMonth,
  onPick,
  onHover,
  onLeave,
  className,
}: CalendarCardProps) {
  const showControls = Boolean(onStep) || (allowYearMode && Boolean(onChangeMode));
  const title = mode === "month" ? `${year} 年 ${month0 + 1} 月` : `${year} 年`;

  return (
    <div className={`td-card td-cal-card${className ? ` ${className}` : ""}`}>
      <div className="td-cal-head">
        <div className="td-cal-head-left">
          <span className="td-kicker-label">{mode === "month" ? "月度热力" : "年度热力"}</span>
          {onResetCurrent ? (
            <button type="button" className="td-cal-title-btn" onClick={onResetCurrent}>
              {title}
            </button>
          ) : (
            <span className="td-cal-title-text">{title}</span>
          )}
        </div>

        {showControls ? (
          <div className="td-cal-ctl">
            {onStep && (
              <>
                <button
                  type="button"
                  className="stats-arrow"
                  aria-label="上一页"
                  disabled={!canPrev}
                  onClick={() => onStep(-1)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="stats-arrow"
                  aria-label="下一页"
                  disabled={!canNext}
                  onClick={() => onStep(1)}
                >
                  ›
                </button>
              </>
            )}
            {allowYearMode && onChangeMode && (
              <SegmentedControl
                ariaLabel="统计范围"
                size="sm"
                value={mode}
                onChange={onChangeMode}
                options={[
                  { value: "month", label: "月" },
                  { value: "year", label: "年" },
                ]}
              />
            )}
          </div>
        ) : (
          <span className="td-kicker-sub">{includeHabits ? "已含习惯打卡" : "仅普通事务"}</span>
        )}
      </div>

      {mode === "month" ? (
        <MonthGrid
          year={year}
          month0={month0}
          buckets={buckets}
          todayKey={todayKey}
          activeKey={activeKey}
          onPick={onPick}
          onHover={onHover}
          onLeave={onLeave}
        />
      ) : (
        <div className="stats-year td-year-grid">
          {Array.from({ length: 12 }, (_, m) => (
            <div key={m} className="stats-mini">
              <button
                type="button"
                className="stats-mini-title"
                onClick={() => onPickYearMonth?.(m)}
              >
                {m + 1} 月
              </button>
              <MonthGrid
                year={year}
                month0={m}
                buckets={buckets}
                todayKey={todayKey}
                compact
                activeKey={activeKey}
                onPick={onPick}
                onHover={onHover}
                onLeave={onLeave}
              />
            </div>
          ))}
        </div>
      )}

      <div className="td-cal-foot num">
        <span className="td-cal-meta">
          {mode === "month"
            ? report.peakDay
              ? `最忙 ${report.peakDay.label}（${report.peakDay.count} 件） · 活跃率 ${report.heatActiveDays}/${report.elapsedDays} 天`
              : `活跃率 0/${report.elapsedDays} 天`
            : includeHabits
              ? "已含习惯打卡 · 点击月份下钻"
              : "仅普通事务 · 点击月份下钻"}
        </span>
        <span className="td-cal-legend" aria-hidden="true">
          <span>少</span>
          <i className="heat-sw heat-l0" />
          <i className="heat-sw heat-l1" />
          <i className="heat-sw heat-l2" />
          <i className="heat-sw heat-l3" />
          <i className="heat-sw heat-l4" />
          <span>多</span>
        </span>
      </div>
    </div>
  );
}
