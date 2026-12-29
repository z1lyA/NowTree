// 1.5.0 / 1.7.0：Stats 底部紧凑单行「林子」卡片。
// 按 YYYY-MM 倒序展示有完成记录的月份（含当月），两侧内置无柄箭头横向滚动；
// 点击任意树木直达 Stats 第 1 页「月度」对应月份；严守 ADR-0002 / ADR-0003。
import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import EucalyptusTree from "../EucalyptusTree";
import {
  TREE_CONFIG,
  formatTreeTooltip,
  type MonthlyTreeSummary,
} from "../../services/treeService";
import type { ClockSlot } from "../../utils/clock";

interface ForestCardProps {
  months: MonthlyTreeSummary[];
  ambientActive: boolean;
  ambientSlot: ClockSlot;
  activeDays: number;
  treeDoneCount: number;
  cardRef?: Ref<HTMLDivElement>;
  onSelectMonth?: (monthKey: string) => void;
}

export default function ForestCard({
  months,
  ambientActive,
  ambientSlot,
  activeDays,
  treeDoneCount,
  cardRef,
  onSelectMonth,
}: ForestCardProps) {
  const remain = Math.max(0, TREE_CONFIG.fullI - treeDoneCount);
  const overflow = Math.max(0, treeDoneCount - TREE_CONFIG.fullI);

  const rowRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const syncScroll = useCallback(() => {
    const el = rowRef.current;
    if (!el) {
      setCanLeft(false);
      setCanRight(false);
      return;
    }
    setCanLeft(el.scrollLeft > 2);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    syncScroll();
    const el = rowRef.current;
    if (!el) return;
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncScroll) : null;
    ro?.observe(el);
    window.addEventListener("resize", syncScroll);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", syncScroll);
    };
  }, [months.length, syncScroll]);

  const scrollByStep = (dir: -1 | 1) => {
    const el = rowRef.current;
    if (!el) return;
    const dist = Math.max(180, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: dir * dist, behavior: "smooth" });
  };

  return (
    <div ref={cardRef} className="stats-card stats-forest">
      <div className="stats-forest-meta">
        <div className="stats-kicker stats-forest-kicker">林子</div>
        <div className="stats-forest-stat num">
          本月活跃 <strong>{activeDays}</strong> 天
        </div>
        <div className="stats-leaf-pill">
          {remain === 0 ? (
            <>
              <span className="stats-leaf-seg">已满叶</span>
              <span className="stats-dot">·</span>
              <span className="stats-leaf-seg">
                丰盈叠生{overflow > 0 ? <> <strong>+{overflow}&nbsp;件</strong></> : null}
              </span>
            </>
          ) : (
            <>
              <span className="stats-leaf-seg">
                {treeDoneCount === 0 ? "新芽待发" : "节奏稳健"}
              </span>
              <span className="stats-dot">·</span>
              <span className="stats-leaf-seg">
                距满叶 <strong>{remain}&nbsp;件</strong>
              </span>
            </>
          )}
        </div>
      </div>
      {months.length === 0 ? (
        <div className="stats-forest-empty">暂无记录</div>
      ) : (
        <div className="stats-forest-scroll-wrap">
          <button
            type="button"
            className="stats-forest-arrow"
            aria-label="向左滚动林子"
            disabled={!canLeft}
            onClick={() => scrollByStep(-1)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div
            ref={rowRef}
            className="stats-forest-row"
            role="list"
            aria-label="林子月度树木"
            onScroll={syncScroll}
          >
            {months.map((m) => {
              const showAmbient = m.isCurrentMonth && ambientActive;
              const tooltip = m.isCurrentMonth
                ? formatTreeTooltip(m, { active: ambientActive, slot: ambientSlot })
                : formatTreeTooltip(m, false);
              return (
                <button
                  key={m.monthKey}
                  type="button"
                  className="stats-forest-item"
                  role="listitem"
                  title={`${tooltip}（点击跳转到该月）`}
                  aria-label={`${tooltip}（点击跳转到该月）`}
                  onClick={() => onSelectMonth?.(m.monthKey)}
                >
                  <EucalyptusTree
                    growth={m.growth}
                    doneCount={m.doneCount}
                    ambientSlot={ambientSlot}
                    showAmbient={showAmbient}
                    width={96}
                    height={72}
                    ariaLabel={tooltip}
                  />
                  <span className="stats-forest-label num">{m.monthKey}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="stats-forest-arrow"
            aria-label="向右滚动林子"
            disabled={!canRight}
            onClick={() => scrollByStep(1)}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>
      )}
    </div>
  );
}
