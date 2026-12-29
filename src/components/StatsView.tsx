// 1.4.0：统计视图。聚合全部在前端做（T3）：历史 + 工作视图 + Inbox 三路数据合并后交给 statsService。
// 页面顺序：完成热力 ｜ 竖排今日时段 → 灵感转化 ｜ 清理 → 林子。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTxStore } from "../store/useTxStore";
import { useIncludeHabits } from "../utils/historyPrefs";
import {
  bucketByDay,
  cleanupStats,
  completionSummary,
  conversionStats,
  earliestDataMonth,
  mergeRows,
} from "../services/statsService";
import {
  buildForestMonths,
  hasHabitCompletedOnDay,
  summarizeMonthTree,
} from "../services/treeService";
import HourStrip from "./stats/HourStrip";
import MonthGrid from "./stats/MonthGrid";
import HeatPopover, { inSafeCorridor, type PopoverTarget } from "./stats/HeatPopover";
import SummaryCard from "./stats/SummaryCard";
import ConversionCard from "./stats/ConversionCard";
import CleanupCard from "./stats/CleanupCard";
import ForestCard from "./stats/ForestCard";
import SegmentedControl from "./common/SegmentedControl";

type Mode = "month" | "year";

export default function StatsView({ forestScrollKey = 0 }: { forestScrollKey?: number }) {
  const history = useTxStore((s) => s.history);
  const active = useTxStore((s) => s.active);
  const inbox = useTxStore((s) => s.inbox);
  const loadHistory = useTxStore((s) => s.loadHistory);
  const loadInbox = useTxStore((s) => s.loadInbox);
  const todayKey = useTxStore((s) => s.todayKey);
  const [includeHabits, setIncludeHabits] = useIncludeHabits();

  const [mode, setMode] = useState<Mode>("month");
  const [cursor, setCursor] = useState(() => {
    const n = new Date();
    return { year: n.getFullYear(), month0: n.getMonth() };
  });
  const [popover, setPopover] = useState<PopoverTarget | null>(null);
  const popoverRef = useRef<PopoverTarget | null>(null);
  popoverRef.current = popover;
  const popRectRef = useRef<DOMRect | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: -1, y: -1 });
  const openTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const forestRef = useRef<HTMLDivElement | null>(null);

  // 点击侧栏底部月度树跳转过来时，平滑滚动到「林子」卡片；尊重系统减弱动态效果偏好
  useEffect(() => {
    if (forestScrollKey <= 0) return;
    const el = forestRef.current;
    if (!el) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const raf = window.requestAnimationFrame(() => {
      el.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "end",
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [forestScrollKey]);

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

  // 浮层打开时跟踪光标坐标，供 Safe Triangle 安全走廊判定使用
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
  const buckets = useMemo(() => bucketByDay(rows, includeHabits), [rows, includeHabits]);
  // todayKey 作依赖：跨零点后今日格、概况、转化、清理与林子自动切换到新的一天
  const todayDate = useMemo(() => new Date(`${todayKey}T12:00:00`), [todayKey]);
  const todayRows = useMemo(() => buckets.get(todayKey) ?? [], [buckets, todayKey]);
  const summary = useMemo(
    () => completionSummary(rows, includeHabits, todayDate),
    [rows, includeHabits, todayDate],
  );
  const conversion = useMemo(() => conversionStats(rows, todayDate), [rows, todayDate]);
  const cleanup = useMemo(
    () => cleanupStats(rows, includeHabits, todayDate),
    [rows, includeHabits, todayDate],
  );
  const currentMonthKey = todayKey.slice(0, 7);
  const currentMonthTree = useMemo(
    () => summarizeMonthTree(rows, currentMonthKey, todayDate),
    [rows, currentMonthKey, todayDate],
  );
  // 林子固定排除习惯、往月 cap = 1，不随顶栏「包含习惯」开关变化，与侧栏月度树保持同口径
  const forestMonths = useMemo(
    () => buildForestMonths(rows, todayDate),
    [rows, todayDate],
  );
  const hasHabitToday = useMemo(
    () => hasHabitCompletedOnDay(rows, todayKey),
    [rows, todayKey],
  );

  // 翻页边界：最早到有数据的月份（没有数据则停在本月），最晚到本月（不翻未来）
  const earliest = useMemo(() => earliestDataMonth(buckets), [buckets]);
  const curYear = todayDate.getFullYear();
  const curMonth0 = todayDate.getMonth();
  const minYear = earliest?.year ?? curYear;
  const minMonth0 = earliest?.month0 ?? curMonth0;

  const monthIdx = cursor.year * 12 + cursor.month0;
  const canPrev =
    mode === "month" ? monthIdx > minYear * 12 + minMonth0 : cursor.year > minYear;
  const canNext = mode === "month" ? monthIdx < curYear * 12 + curMonth0 : cursor.year < curYear;

  const closePopover = useCallback(() => {
    clearTimers();
    setPopover(null);
  }, [clearTimers]);

  // 点击立即切换（兜底触控或快点）
  const pick = useCallback(
    (t: PopoverTarget) => {
      clearTimers();
      setPopover((cur) => (cur?.key === t.key ? null : t));
    },
    [clearTimers],
  );

  // 悬停逻辑（Safe Triangle 安全走廊 + 零延迟切换）：
  // 1) 浮层尚未打开：悬停 120ms 打开（防扫过页面时乱闪）；
  // 2) 浮层已打开：若光标正在「锚点格子 → 浮层」安全走廊内，冻结切换，让鼠标穿过下方相邻格子直接滚浮层；
  // 3) 一旦光标不在安全走廊内滑到其他格子：零延迟瞬间切换。
  const hoverCell = useCallback(
    (t: PopoverTarget, x: number, y: number) => {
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
    },
    [],
  );

  // 离开格子或浮层：若光标仍在安全走廊内不急着关，否则 140ms 后自动关闭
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

  const enterPopover = useCallback(() => {
    clearTimers();
  }, [clearTimers]);

  const setPopRect = useCallback((r: DOMRect | null) => {
    popRectRef.current = r;
  }, []);

  function step(delta: number) {
    setPopover(null);
    setCursor((c) =>
      mode === "month"
        ? (() => {
            const d = new Date(c.year, c.month0 + delta, 1);
            return { year: d.getFullYear(), month0: d.getMonth() };
          })()
        : { year: c.year + delta, month0: c.month0 },
    );
  }

  function switchMode(next: Mode) {
    setPopover(null);
    setMode(next);
  }

  const title = mode === "month" ? `${cursor.year} 年 ${cursor.month0 + 1} 月` : `${cursor.year} 年`;

  return (
    <section className="view stats-view">
      <header className="view-header ui-view-header">
        <div className="ui-view-header-left">
          <h2>Stats</h2>
          <span className="count-badge">{currentMonthKey}</span>
        </div>
        <label className="history-habit-toggle stats-habit-toggle">
          <input
            type="checkbox"
            checked={includeHabits}
            onChange={(e) => setIncludeHabits(e.target.checked)}
          />
          <span>包含习惯</span>
        </label>
      </header>

      <div className="stats-scroll">
        <div className="stats-top">
          <div className="stats-card stats-cal-card">
            <div className="stats-cal-head">
              <div className="stats-cal-title-wrap">
                <div className="stats-kicker">完成热力</div>
                <button
                  type="button"
                  className="stats-cal-title"
                  onClick={() => {
                    closePopover();
                    setCursor({ year: curYear, month0: curMonth0 });
                  }}
                >
                  {title}
                </button>
              </div>
              <div className="stats-cal-ctl">
                <button
                  type="button"
                  className="stats-arrow"
                  aria-label="上一页"
                  disabled={!canPrev}
                  onClick={() => step(-1)}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="stats-arrow"
                  aria-label="下一页"
                  disabled={!canNext}
                  onClick={() => step(1)}
                >
                  ›
                </button>
                <SegmentedControl
                  ariaLabel="统计范围"
                  size="sm"
                  value={mode}
                  onChange={switchMode}
                  options={[
                    { value: "month", label: "月" },
                    { value: "year", label: "年" },
                  ]}
                />
              </div>
            </div>

            <div className="stats-cal-body">
            {mode === "month" ? (
              <MonthGrid
                year={cursor.year}
                month0={cursor.month0}
                buckets={buckets}
                todayKey={todayKey}
                activeKey={popover?.key ?? null}
                onPick={pick}
                onHover={hoverCell}
                onLeave={leaveHover}
              />
            ) : (
              <div className="stats-year">
                {Array.from({ length: 12 }, (_, m) => (
                  <div key={m} className="stats-mini">
                    <button
                      type="button"
                      className="stats-mini-title"
                      onClick={() => {
                        closePopover();
                        setCursor({ year: cursor.year, month0: m });
                        setMode("month");
                      }}
                    >
                      {m + 1} 月
                    </button>
                    <MonthGrid
                      year={cursor.year}
                      month0={m}
                      buckets={buckets}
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
            )}
            </div>
          </div>

          <div className="stats-card stats-hour-card">
            <div className="stats-kicker">今日时段</div>
            <HourStrip
              todayRows={todayRows}
              activeKey={popover?.key ?? null}
              onPick={pick}
              onHover={hoverCell}
              onLeave={leaveHover}
            />
          </div>
        </div>

        <div className="stats-two">
          <SummaryCard stats={summary} completedTotal={cleanup.completedTotal} />
          <ConversionCard stats={conversion} />
          <CleanupCard stats={cleanup} />
        </div>

        <ForestCard
          cardRef={forestRef}
          months={forestMonths}
          hasHabitToday={hasHabitToday}
          activeDays={currentMonthTree.activeDays}
          treeDoneCount={currentMonthTree.doneCount}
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
