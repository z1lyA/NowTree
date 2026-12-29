// 1.7.0：月度「林子」画廊弹窗（纯浏览只读，开启 closeOnMask）。
// 由侧栏左下角尤加利树点击唤起，释放 Stats「总览」页空间让年度热力舒展全宽展示；
// 两侧无柄箭头横向滚动，点击任意月份树即关闭弹窗并跳转 Stats「月度」页该月。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Modal from "../common/Modal";
import EucalyptusTree from "../EucalyptusTree";
import {
  TREE_CONFIG,
  buildForestMonths,
  formatTreeTooltip,
  summarizeMonthTree,
} from "../../services/treeService";
import type { Transaction } from "../../types/transaction";
import type { ClockSlot } from "../../utils/clock";

interface ForestModalProps {
  rows: Transaction[];
  todayKey: string;
  ambientActive: boolean;
  ambientSlot: ClockSlot;
  onSelectMonth: (monthKey: string) => void;
  onClose: () => void;
}

export default function ForestModal({
  rows,
  todayKey,
  ambientActive,
  ambientSlot,
  onSelectMonth,
  onClose,
}: ForestModalProps) {
  const todayDate = useMemo(() => new Date(`${todayKey}T12:00:00`), [todayKey]);
  const currentMonthKey = todayKey.slice(0, 7);
  const currentMonth = useMemo(
    () => summarizeMonthTree(rows, currentMonthKey, todayDate),
    [rows, currentMonthKey, todayDate],
  );
  const months = useMemo(() => buildForestMonths(rows, todayDate), [rows, todayDate]);

  const remain = Math.max(0, TREE_CONFIG.fullI - currentMonth.doneCount);
  const overflow = Math.max(0, currentMonth.doneCount - TREE_CONFIG.fullI);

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
    el.scrollBy({ left: dir * Math.max(220, Math.round(el.clientWidth * 0.72)), behavior: "smooth" });
  };

  return (
    <Modal
      title="林子"
      onClose={onClose}
      closeOnMask
      className="modal-forest"
      titleExtra={<span className="count-badge">{months.length} 个月</span>}
    >
      <div className="forest-modal-body">
        <div className="forest-modal-meta">
          <div className="stats-forest-stat num">
            本月活跃 <strong>{currentMonth.activeDays}</strong> 天 · 已完成{" "}
            <strong>{currentMonth.doneCount}</strong> 件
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
                  {currentMonth.doneCount === 0 ? "新芽待发" : "节奏稳健"}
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
          <div className="forest-modal-empty">暂无完成记录</div>
        ) : (
          <div className="forest-modal-stage">
            <button
              type="button"
              className="stats-forest-arrow forest-modal-arrow"
              aria-label="向左滚动林子"
              disabled={!canLeft}
              onClick={() => scrollByStep(-1)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>

            <div
              ref={rowRef}
              className="forest-modal-row"
              role="list"
              aria-label="月度树木列表"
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
                    className={`forest-modal-item${m.isCurrentMonth ? " is-current" : ""}`}
                    role="listitem"
                    title={`${tooltip}（点击查看月度统计）`}
                    aria-label={`${tooltip}（点击查看月度统计）`}
                    onClick={() => onSelectMonth(m.monthKey)}
                  >
                    <EucalyptusTree
                      growth={m.growth}
                      doneCount={m.doneCount}
                      ambientSlot={ambientSlot}
                      showAmbient={showAmbient}
                      width={144}
                      height={108}
                      ariaLabel={tooltip}
                    />
                    <span className="forest-modal-month num">{m.monthKey}</span>
                    <span className="forest-modal-sub num">
                      {m.activeDays} 天 · {m.doneCount} 件
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="stats-forest-arrow forest-modal-arrow"
              aria-label="向右滚动林子"
              disabled={!canRight}
              onClick={() => scrollByStep(1)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        )}

        <div className="forest-modal-hint">点击任意月份树，可跳转查看当月热力与时段统计</div>
      </div>
    </Modal>
  );
}
