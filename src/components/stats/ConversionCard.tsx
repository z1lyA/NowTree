// 1.4.0：灵感转化卡。左右两列 = 本周 / 本月，大数字下一行「平均 · 转化」；
// 卡底一行「本月去向」，图标就是侧栏的那一套，所以不需要文字图例。
import type { ReactNode } from "react";
import type { ConversionStats, PeriodConversion } from "../../services/statsService";
import { NAV_ICONS } from "../navIcons";

const DEST_ICONS: { key: keyof PeriodConversion["destinations"]; icon: ReactNode; name: string }[] = [
  { key: "next", icon: NAV_ICONS.next, name: "Next" },
  { key: "project", icon: NAV_ICONS.project, name: "Project" },
  { key: "waiting", icon: NAV_ICONS.waiting, name: "Waiting" },
  { key: "someday", icon: NAV_ICONS.someday, name: "Someday" },
];

function avgText(p: PeriodConversion): string {
  return p.avgDays == null ? "—" : `${p.avgDays.toFixed(1)} 天`;
}

function rateText(p: PeriodConversion): string {
  return p.rate == null ? "—" : `${Math.round(p.rate * 100)}%`;
}

function Period({ label, data }: { label: string; data: PeriodConversion }) {
  return (
    <div className="stats-period">
      <div className="stats-big sm">{data.converted}<span className="stats-unit">条</span></div>
      <div className="stats-period-text">
        <div className="stats-label">{label}</div>
        <div className="stats-period-line num">
          平均 {avgText(data)}
          <span className="stats-dot">·</span>
          转化 {rateText(data)}
        </div>
      </div>
    </div>
  );
}

export default function ConversionCard({ stats }: { stats: ConversionStats }) {
  const d = stats.month.destinations;
  return (
    <div className="stats-card stats-conversion">
      <div className="stats-kicker">灵感转化</div>
      <div className="stats-periods">
        <Period label="本周" data={stats.week} />
        <Period label="本月" data={stats.month} />
      </div>
      <div className="stats-dest">
        <span className="stats-dest-label">本月去向</span>
        {DEST_ICONS.map((x) => (
          <span key={x.key} className="stats-dest-item" title={x.name}>
            {x.icon}
            {d[x.key]}
          </span>
        ))}
      </div>
    </div>
  );
}
