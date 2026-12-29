// 1.4.0 / 1.7.0：完成概况卡（32px 本月完成大数字 + 今日/本周 + 累计已完成）。
// 树口径指标（活跃天数 / 距满叶）归位到「林子」卡片，避免口径混放。
import type { CompletionSummary } from "../../services/statsService";

export interface SummaryCardProps {
  stats: CompletionSummary;
  completedTotal: number;
}

export default function SummaryCard({ stats, completedTotal }: SummaryCardProps) {
  return (
    <div className="stats-card stats-summary">
      <div className="stats-kicker">完成概况</div>
      <div className="stats-hero-row">
        <span className="stats-big stats-hero-num">{stats.month}</span>
        <span className="stats-unit">条</span>
        <span className="stats-label stats-hero-sub">本月</span>
      </div>
      <div className="stats-summary-meta num">
        <span>今日 <strong>{stats.today}</strong></span>
        <span className="stats-dot">·</span>
        <span>本周 <strong>{stats.week}</strong></span>
      </div>
      <div className="stats-summary-foot num">
        <span className="stats-label">累计已完成</span>
        <span className="stats-total-wrap">
          <strong className="stats-summary-total">{completedTotal}</strong>
          <span className="stats-unit">条</span>
        </span>
      </div>
    </div>
  );
}
