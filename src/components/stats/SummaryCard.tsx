// 1.7.0：累计完成概况卡（供 Stats「总览」页使用；展示有史以来总数与各分类汇总，不再显示今日/本周）。
import type { AllTimeCompletionStats } from "../../services/statsService";
import { CATEGORY_COLORS } from "./MonthCharts";

export interface SummaryCardProps {
  stats: AllTimeCompletionStats;
  includeHabits: boolean;
}

export default function SummaryCard({ stats, includeHabits }: SummaryCardProps) {
  return (
    <div className="stats-card stats-alltime-summary">
      <div className="td-kicker">
        <span>累计完成概况</span>
        <span className="td-kicker-sub num">
          {stats.activeMonths} 个月 · 活跃 {stats.activeDays} 天
        </span>
      </div>
      <div className="stats-alltime-hero">
        <span className="stats-big stats-hero-num num">{stats.displayTotal}</span>
        <span className="stats-unit">条累计</span>
        {includeHabits && stats.habitCount > 0 && (
          <span className="stats-alltime-sub num">含习惯 {stats.habitCount}</span>
        )}
      </div>
      <div className="stats-alltime-cats num">
        <span className="td-cat-item">
          <i className="td-dot" style={{ background: CATEGORY_COLORS.next }} />
          <span>Next <strong>{stats.next}</strong></span>
        </span>
        <span className="td-cat-item">
          <i className="td-dot" style={{ background: CATEGORY_COLORS.project }} />
          <span>
            Project <strong>{stats.project}</strong>
            {stats.completedProjects > 0 ? ` (含${stats.completedProjects})` : ""}
          </span>
        </span>
        <span className="td-cat-item">
          <i className="td-dot" style={{ background: CATEGORY_COLORS.waiting }} />
          <span>Waiting <strong>{stats.waiting}</strong></span>
        </span>
        <span className="td-cat-item">
          <i className="td-dot" style={{ background: CATEGORY_COLORS.someday }} />
          <span>Someday <strong>{stats.someday}</strong></span>
        </span>
        {!includeHabits && stats.habitCount > 0 && (
          <span className="stats-alltime-habit">习惯打卡 {stats.habitCount} 次（独立）</span>
        )}
      </div>
    </div>
  );
}
