// 1.4.0 / 1.7.0：清理卡。纯粹回答「有没有东西在积灰」：最久没处理的 Inbox / Waiting / Someday。
// 大数字在左，标签与事务标题在右；没有对应数据整行不显示，全部为空时轻文案提示。
import type { CleanupStats, StaleItem } from "../../services/statsService";

function StaleRow({ label, item }: { label: string; item: StaleItem | null }) {
  if (!item) return null;
  return (
    <div className="stats-row">
      <div className="stats-big sm">{item.days}<span className="stats-unit">天</span></div>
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
  const hasAny = Boolean(stats.oldestInbox || stats.oldestWaiting || stats.oldestSomeday);
  return (
    <div className="stats-card stats-cleanup">
      <div className="stats-kicker">清理</div>
      {hasAny ? (
        <>
          <StaleRow label="最久 Inbox" item={stats.oldestInbox} />
          <StaleRow label="最久 Waiting" item={stats.oldestWaiting} />
          <StaleRow label="最久 Someday" item={stats.oldestSomeday} />
        </>
      ) : (
        <div className="stats-cleanup-empty">暂无积压</div>
      )}
    </div>
  );
}
