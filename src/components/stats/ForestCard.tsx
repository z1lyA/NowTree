// 1.5.0 / 1.7.0：Stats 底部紧凑单行「林子」卡片。
// 按 YYYY-MM 倒序展示有完成记录的月份（含当月）；往月 cap = 1 且不显示今日暖日氛围层；
// 左侧聚合当月树口径指标（活跃天数 + 距满叶/丰盈叠生胶囊），严守 ADR-0002。
import type { Ref } from "react";
import EucalyptusTree from "../EucalyptusTree";
import {
  TREE_CONFIG,
  formatTreeTooltip,
  type MonthlyTreeSummary,
} from "../../services/treeService";

interface ForestCardProps {
  months: MonthlyTreeSummary[];
  hasHabitToday: boolean;
  activeDays: number;
  treeDoneCount: number;
  cardRef?: Ref<HTMLDivElement>;
}

export default function ForestCard({
  months,
  hasHabitToday,
  activeDays,
  treeDoneCount,
  cardRef,
}: ForestCardProps) {
  const remain = Math.max(0, TREE_CONFIG.fullI - treeDoneCount);
  const overflow = Math.max(0, treeDoneCount - TREE_CONFIG.fullI);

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
        <div className="stats-forest-row" role="list" aria-label="林子月度树木">
          {months.map((m) => {
            const showSun = m.isCurrentMonth && hasHabitToday;
            const tooltip = formatTreeTooltip(m, showSun);
            return (
              <div
                key={m.monthKey}
                className="stats-forest-item"
                role="listitem"
                title={tooltip}
              >
                <EucalyptusTree
                  growth={m.growth}
                  doneCount={m.doneCount}
                  showAmbientSun={showSun}
                  width={96}
                  height={72}
                  ariaLabel={tooltip}
                />
                <span className="stats-forest-label num">{m.monthKey}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
