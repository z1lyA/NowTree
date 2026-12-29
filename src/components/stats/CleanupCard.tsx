// 1.7.0：积压清单卡（2 列横排：久置 Waiting / 久置 Someday，每列最多 4 项，为下方通栏年度热力腾出全宽）。
import type { CleanupStats, StaleItem } from "../../services/statsService";

function BacklogColumn({ label, items }: { label: string; items: StaleItem[] }) {
  return (
    <div className="stats-cleanup-col">
      <div className="stats-cleanup-col-head">
        <span className="stats-label">{label}</span>
        <span className="stats-cleanup-count num">{items.length > 0 ? `最久 ${items.length} 项` : "清空"}</span>
      </div>
      {items.length > 0 ? (
        <ul className="stats-cleanup-list">
          {items.map((item, idx) => (
            <li key={`${label}-${idx}-${item.title}`} className="stats-cleanup-item">
              <span className="stats-cleanup-days num">
                <strong>{item.days}</strong>
                <span>天</span>
              </span>
              <span className="stats-cleanup-title" title={item.title}>
                {item.title}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="stats-cleanup-col-empty">暂无积压</div>
      )}
    </div>
  );
}

export default function CleanupCard({ stats }: { stats: CleanupStats }) {
  const hasAny = stats.topWaiting.length > 0 || stats.topSomeday.length > 0;
  return (
    <div className="stats-card stats-cleanup stats-cleanup-wide">
      <div className="stats-kicker">积压清单</div>
      {hasAny ? (
        <div className="stats-cleanup-grid stats-cleanup-grid--2">
          <BacklogColumn label="久置 Waiting" items={stats.topWaiting} />
          <BacklogColumn label="久置 Someday" items={stats.topSomeday} />
        </div>
      ) : (
        <div className="stats-cleanup-empty">暂无积压，两列都很清爽</div>
      )}
    </div>
  );
}
