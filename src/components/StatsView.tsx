// 1.4.0 / 1.7.0：统计视图（两页零滚动翻页架构）。
// - 第 1 页「月度」：月热力日历（紧凑不拉长）｜日时段横柱 + 星期节奏，底部通栏月度汇总与四色分类构成；
// - 第 2 页「总览」：左（累计完成概况 + 累计灵感转化）｜右（放大年度热力，点击下钻回第 1 页）→ 积压清单（Next / Waiting / Someday 每列最多 4 项）→ 林子（两侧无柄箭头横向滚动，点击跳到对应月份）；
// - 侧边无柄折线箭头 + 底部圆点 + 顶栏分段器三种方式切换；全页零滚动。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTxStore } from "../store/useTxStore";
import { useIncludeHabits } from "../utils/historyPrefs";
import {
  allTimeCompletionStats,
  allTimeConversionStats,
  bucketByDay,
  cleanupStats,
  earliestDataMonth,
  mergeRows,
} from "../services/statsService";
import { buildMonthTreeReport } from "../services/monthReportService";
import { useClockSlot } from "../hooks/useClockSlot";
import CalendarCard from "./stats/CalendarCard";
import MonthGrid from "./stats/MonthGrid";
import { CategoryBreakdown, MonthHourChart, MonthWeekdayChart, fmtMomText } from "./stats/MonthCharts";
import HeatPopover, { inSafeCorridor, type PopoverTarget } from "./stats/HeatPopover";
import SummaryCard from "./stats/SummaryCard";
import ConversionCard from "./stats/ConversionCard";
import CleanupCard from "./stats/CleanupCard";
import SegmentedControl from "./common/SegmentedControl";

type StatsPage = "month" | "overview";

const pad2 = (n: number) => String(n).padStart(2, "0");

export default function StatsView({
  treeMonthRequest = null,
}: {
  treeMonthRequest?: { monthKey: string; seq: number } | null;
}) {
  const history = useTxStore((s) => s.history);
  const active = useTxStore((s) => s.active);
  const inbox = useTxStore((s) => s.inbox);
  const loadHistory = useTxStore((s) => s.loadHistory);
  const loadInbox = useTxStore((s) => s.loadInbox);
  const todayKey = useTxStore((s) => s.todayKey);
  const [includeHabits, setIncludeHabits] = useIncludeHabits();

  const [page, setPage] = useState<StatsPage>("month");
  const [cursor, setCursor] = useState(() => {
    const n = new Date();
    return { year: n.getFullYear(), month0: n.getMonth() };
  });
  const [yearCursor, setYearCursor] = useState(() => new Date().getFullYear());
  const [popover, setPopover] = useState<PopoverTarget | null>(null);
  const popoverRef = useRef<PopoverTarget | null>(null);
  popoverRef.current = popover;
  const popRectRef = useRef<DOMRect | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const jumpToMonth = useCallback((monthKey: string) => {
    const [y, m] = monthKey.split("-").map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m)) return;
    setPopover(null);
    setCursor({ year: y, month0: m - 1 });
    setPage("month");
  }, []);

  // 点击侧栏左下角树跳过来时，切到「月度」页并定位到对应月份
  useEffect(() => {
    if (!treeMonthRequest || treeMonthRequest.seq <= 0) return;
    jumpToMonth(treeMonthRequest.monthKey);
  }, [treeMonthRequest, jumpToMonth]);

  const clearTimers = useCallback(() => {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimers(), [clearTimers]);

  useEffect(() => {
    if (!popover) return;
    const onMove = (e: MouseEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [popover]);

  useEffect(() => {
    void loadHistory();
    void loadInbox();
  }, [loadHistory, loadInbox]);

  const rows = useMemo(() => mergeRows(history, active, inbox), [history, active, inbox]);
  const yearBuckets = useMemo(() => bucketByDay(rows, includeHabits), [rows, includeHabits]);
  const todayDate = useMemo(() => new Date(`${todayKey}T12:00:00`), [todayKey]);
  const allTimeSummary = useMemo(
    () => allTimeCompletionStats(rows, includeHabits),
    [rows, includeHabits],
  );
  const allTimeConversion = useMemo(() => allTimeConversionStats(rows), [rows]);
  const cleanup = useMemo(
    () => cleanupStats(rows, includeHabits, todayDate),
    [rows, includeHabits, todayDate],
  );
  const activeMonthKey = `${cursor.year}-${pad2(cursor.month0 + 1)}`;
  const { bounds: slotBounds } = useClockSlot();
  const activeReport = useMemo(
    () => buildMonthTreeReport(rows, activeMonthKey, includeHabits, todayDate, slotBounds),
    [rows, activeMonthKey, includeHabits, todayDate, slotBounds],
  );

  // 翻月 / 翻年边界：最早到有数据的月份（没有数据则停在本月），最晚到本月（不翻未来）
  const earliest = useMemo(() => earliestDataMonth(yearBuckets), [yearBuckets]);
  const curYear = todayDate.getFullYear();
  const curMonth0 = todayDate.getMonth();
  const minYear = earliest?.year ?? curYear;
  const minMonth0 = earliest?.month0 ?? curMonth0;

  const monthIdx = cursor.year * 12 + cursor.month0;
  const canPrevMonth = monthIdx > minYear * 12 + minMonth0;
  const canNextMonth = monthIdx < curYear * 12 + curMonth0;
  const canPrevYear = yearCursor > minYear;
  const canNextYear = yearCursor < curYear;

  const closePopover = useCallback(() => {
    clearTimers();
    setPopover(null);
  }, [clearTimers]);

  const pick = useCallback(
    (t: PopoverTarget) => {
      clearTimers();
      setPopover((cur) => (cur?.key === t.key ? null : t));
    },
    [clearTimers],
  );

  const hoverCell = useCallback((t: PopoverTarget, x: number, y: number) => {
    pointerRef.current = { x, y };
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    const cur = popoverRef.current;
    const popRect = popRectRef.current;
    if (cur && cur.key !== t.key && popRect && inSafeCorridor(x, y, cur.anchor, popRect)) {
      return;
    }
    if (cur) {
      if (cur.key !== t.key) setPopover(t);
      return;
    }
    openTimerRef.current = window.setTimeout(() => {
      openTimerRef.current = null;
      setPopover(t);
    }, 120);
  }, []);

  const leaveHover = useCallback(() => {
    if (openTimerRef.current != null) {
      window.clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      const cur = popoverRef.current;
      const popRect = popRectRef.current;
      const { x, y } = pointerRef.current;
      if (cur && popRect && inSafeCorridor(x, y, cur.anchor, popRect)) return;
      setPopover(null);
    }, 140);
  }, []);

  const enterPopover = useCallback(() => clearTimers(), [clearTimers]);
  const setPopRect = useCallback((r: DOMRect | null) => {
    popRectRef.current = r;
  }, []);

  function stepMonth(delta: number) {
    closePopover();
    setCursor((c) => {
      const d = new Date(c.year, c.month0 + delta, 1);
      return { year: d.getFullYear(), month0: d.getMonth() };
    });
  }

  function switchPage(next: StatsPage) {
    closePopover();
    setPage(next);
  }

  return (
    <section className="view stats-view stats-paged-view">
      <header className="view-header ui-view-header">
        <div className="ui-view-header-left">
          <h2>Stats</h2>
          <span className="count-badge">{page === "month" ? activeMonthKey : "累计总览"}</span>
        </div>
        <div className="stats-header-right">
          <SegmentedControl
            ariaLabel="统计分页"
            size="sm"
            value={page}
            onChange={switchPage}
            options={[
              { value: "month", label: "月度" },
              { value: "overview", label: "总览" },
            ]}
          />
          <label className="history-habit-toggle stats-habit-toggle">
            <input
              type="checkbox"
              checked={includeHabits}
              onChange={(e) => setIncludeHabits(e.target.checked)}
            />
            <span>包含习惯</span>
          </label>
        </div>
      </header>

      <div className="stats-stage-wrap">
        <button
          type="button"
          className="stats-side-arrow stats-side-arrow--prev"
          aria-label="上一页（月度）"
          title="月度"
          disabled={page === "month"}
          onClick={() => switchPage("month")}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <div className="stats-page-stage">
          <AnimatePresence mode="wait" initial={false}>
            {page === "month" ? (
              <motion.div
                key="stats-p1"
                className="stats-page stats-page-rhythm"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className="stats-rhythm-grid">
                  <CalendarCard
                    year={cursor.year}
                    month0={cursor.month0}
                    mode="month"
                    canPrev={canPrevMonth}
                    canNext={canNextMonth}
                    buckets={activeReport.buckets}
                    todayKey={todayKey}
                    includeHabits={includeHabits}
                    report={activeReport}
                    activeKey={popover?.key ?? null}
                    onStep={stepMonth}
                    onResetCurrent={() => {
                      closePopover();
                      setCursor({ year: curYear, month0: curMonth0 });
                    }}
                    onPick={pick}
                    onHover={hoverCell}
                    onLeave={leaveHover}
                  />

                  <div className="td-right-stack stats-rhythm-right">
                    <MonthHourChart
                      report={activeReport}
                      slotBounds={slotBounds}
                      keyPrefix="st"
                      activeKey={popover?.key ?? null}
                      onPick={pick}
                      onHover={hoverCell}
                      onLeave={leaveHover}
                    />
                    <MonthWeekdayChart report={activeReport} />
                  </div>
                </div>

                {/* 底部通栏（与总览页「林子」等高对齐） */}
                <div className="td-card stats-month-banner">
                  <div className="stats-banner-left">
                    <div className="td-kpi-row">
                      <span className="td-kpi-num num">{activeReport.treeTotal}</span>
                      <span className="td-kpi-unit">件普通事务</span>
                      <span className="td-kpi-days num">活跃 {activeReport.treeActiveDays} 天</span>
                      {activeReport.mom && (
                        <span className={`td-mom-pill num${activeReport.mom.diff < 0 ? " is-down" : ""}`}>
                          {fmtMomText(activeReport.mom)}
                        </span>
                      )}
                    </div>
                    <div className="td-rhythm stats-rhythm-line num">
                      {activeReport.heatActiveDays > 0 ? (
                        <>
                          <span className="stats-rseg">活跃日均 <strong>{activeReport.dailyAvgActive.toFixed(1)}</strong></span>
                          <span className="stats-dot">·</span>
                          <span className="stats-rseg">中位数 <strong>{activeReport.dailyMedianActive}</strong></span>
                          <span className="stats-dot">·</span>
                          <span className="stats-rseg">
                            峰值 <strong>{activeReport.peakDay?.count ?? 0}</strong> 件
                            {activeReport.peakDay ? `（${activeReport.peakDay.label}）` : ""}
                          </span>
                          <span className="stats-dot">·</span>
                          <span className="stats-rseg">最长连续 <strong>{activeReport.longestStreak}</strong> 天</span>
                        </>
                      ) : (
                        <span>{activeMonthKey} 暂无完成记录</span>
                      )}
                    </div>
                  </div>
                  <div className="stats-banner-right">
                    <CategoryBreakdown
                      categories={activeReport.categories}
                      total={activeReport.treeTotal}
                      habitCount={activeReport.habitCount}
                      habitActiveDays={activeReport.habitActiveDays}
                    />
                  </div>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="stats-p2"
                className="stats-page stats-page-overview"
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              >
                {/* 顶部：左（累计完成概况 + 累计灵感转化）｜右（2 列积压清单）；中部：全宽放大年度热力；底部：林子 */}
                <div className="stats-overview-top">
                  <div className="stats-overview-left">
                    <SummaryCard stats={allTimeSummary} includeHabits={includeHabits} />
                    <ConversionCard stats={allTimeConversion} />
                  </div>
                  <CleanupCard stats={cleanup} />
                </div>

                <div className="td-card stats-year-card stats-year-full">
                  <div className="td-cal-head">
                    <div className="td-cal-head-left">
                      <span className="td-kicker-label">年度热力</span>
                      <span className="td-cal-title-text stats-year-num num">{yearCursor} 年</span>
                    </div>
                    <div className="td-cal-ctl">
                      <button
                        type="button"
                        className="stats-arrow"
                        aria-label="上一年"
                        disabled={!canPrevYear}
                        onClick={() => {
                          closePopover();
                          setYearCursor((y) => y - 1);
                        }}
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="stats-arrow"
                        aria-label="下一年"
                        disabled={!canNextYear}
                        onClick={() => {
                          closePopover();
                          setYearCursor((y) => y + 1);
                        }}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                  <div className="stats-year stats-year-overview">
                    {Array.from({ length: 12 }, (_, m) => (
                      <div key={m} className="stats-mini">
                        <button
                          type="button"
                          className="stats-mini-title"
                          onClick={() => jumpToMonth(`${yearCursor}-${pad2(m + 1)}`)}
                        >
                          {m + 1} 月
                        </button>
                        <MonthGrid
                          year={yearCursor}
                          month0={m}
                          buckets={yearBuckets}
                          todayKey={todayKey}
                          compact
                          activeKey={popover?.key ?? null}
                          onPick={pick}
                          onHover={hoverCell}
                          onLeave={leaveHover}
                        />
                      </div>
                    ))}
                  </div>
                  <div className="td-cal-foot">
                    <span className="td-cal-meta">点击任意月份标题可跳回「月度」页查看详情</span>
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
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <button
          type="button"
          className="stats-side-arrow stats-side-arrow--next"
          aria-label="下一页（总览）"
          title="总览"
          disabled={page === "overview"}
          onClick={() => switchPage("overview")}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      {/* 底部轻巧分页圆点 */}
      <div className="stats-pager" role="navigation" aria-label="统计页码">
        <button
          type="button"
          className={`stats-pager-dot${page === "month" ? " is-active" : ""}`}
          aria-label="第 1 页：月度"
          aria-current={page === "month" ? "page" : undefined}
          onClick={() => switchPage("month")}
        />
        <button
          type="button"
          className={`stats-pager-dot${page === "overview" ? " is-active" : ""}`}
          aria-label="第 2 页：总览"
          aria-current={page === "overview" ? "page" : undefined}
          onClick={() => switchPage("overview")}
        />
      </div>

      {popover && (
        <HeatPopover
          target={popover}
          onClose={closePopover}
          onMouseEnter={enterPopover}
          onMouseLeave={leaveHover}
          onRect={setPopRect}
        />
      )}
    </section>
  );
}
