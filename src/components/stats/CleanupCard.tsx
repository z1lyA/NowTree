// 1.4.0：清理卡。回答「有没有东西在积灰」：已完成总数 + 最久没处理的 Inbox / Waiting / Someday。
// 大数字在左，标签与事务标题在右；没有对应数据（比如没有任何 Waiting）整行不显示。
import type { CleanupStats, StaleItem } from "../../services/statsService";

function StaleRow({ label, item }: { label: string; item: StaleItem | null }) {
  if (!item) return null;
  return (
    <div className="stats-row">
      <div className="stats-big sm">{item.days} 天</div>
      <div className="stats-row-text">
        <div className="stats-label">{label}</div>
        <div className="stats-row-title" title={item.title}>
          {item.title}
        </div>
      </div>
    </div>
  );
}

export default function CleanupCard({ stats }: { stats: CleanupStats }) {
  return (
    <div className="stats-card stats-cleanup">
      <div className="stats-kicker">清理</div>
      <div className="stats-row">
        <div className="stats-big sm">{stats.completedTotal}<span className="stats-unit">条</span></div>
        <div className="stats-row-text">
          <div className="stats-label">已完成</div>
        </div>
      </div>
      <StaleRow label="最久 Inbox" item={stats.oldestInbox} />
      <StaleRow label="最久 Waiting" item={stats.oldestWaiting} />
      <StaleRow label="最久 Someday" item={stats.oldestSomeday} />
    </div>
  );
}
