// 1.5.0：Stats 底部紧凑单行「林子」卡片。
// 按 YYYY-MM 倒序展示有完成记录的月份（含当月）；往月 cap = 1 且不显示今日暖日氛围层；
// 数据由 StatsView 从合并后的完整行传入，不受顶栏「包含习惯」开关影响。
import type { Ref } from "react";
import EucalyptusTree from "../EucalyptusTree";
import { formatTreeTooltip, type MonthlyTreeSummary } from "../../services/treeService";

interface ForestCardProps {
  months: MonthlyTreeSummary[];
  hasHabitToday: boolean;
  cardRef?: Ref<HTMLDivElement>;
}

export default function ForestCard({ months, hasHabitToday, cardRef }: ForestCardProps) {
  return (
    <div ref={cardRef} className="stats-card stats-forest">
      <div className="stats-kicker stats-forest-kicker">林子</div>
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
