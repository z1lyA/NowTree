// 1.4.0：完成概况卡（今日 / 本周 / 本月完成数量，与热力图同口径，受「包含习惯」控制）。
import type { CompletionSummary } from "../../services/statsService";

export default function SummaryCard({ stats }: { stats: CompletionSummary }) {
  return (
    <div className="stats-card stats-summary">
      <div className="stats-kicker">完成概况</div>
      <div className="stats-summary-grid">
        <div className="stats-summary-item">
          <div className="stats-big sm">{stats.today}<span className="stats-unit">条</span></div>
          <div className="stats-label">今日</div>
        </div>
        <div className="stats-summary-item">
          <div className="stats-big sm">{stats.week}<span className="stats-unit">条</span></div>
          <div className="stats-label">本周</div>
        </div>
        <div className="stats-summary-item">
          <div className="stats-big sm">{stats.month}<span className="stats-unit">条</span></div>
          <div className="stats-label">本月</div>
        </div>
      </div>
    </div>
  );
}
