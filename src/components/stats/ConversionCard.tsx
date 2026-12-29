// 1.7.0：累计灵感转化卡（供 Stats「总览」页使用；展示有史以来全部转化、平均停留、转化率与去向）。
import type { ReactNode } from "react";
import type { PeriodConversion } from "../../services/statsService";
import { NAV_ICONS } from "../navIcons";

const DEST_ICONS: { key: keyof PeriodConversion["destinations"]; icon: ReactNode; name: string }[] = [
  { key: "next", icon: NAV_ICONS.next, name: "Next" },
  { key: "project", icon: NAV_ICONS.project, name: "Project" },
  { key: "waiting", icon: NAV_ICONS.waiting, name: "Waiting" },
  { key: "someday", icon: NAV_ICONS.someday, name: "Someday" },
];

export default function ConversionCard({ stats }: { stats: PeriodConversion }) {
  const avg = stats.avgDays == null ? "—" : `${stats.avgDays.toFixed(1)} 天`;
  const rate = stats.rate == null ? "—" : `${Math.round(stats.rate * 100)}%`;
  const d = stats.destinations;

  return (
    <div className="stats-card stats-alltime-conv">
      <div className="td-kicker">
        <span>累计灵感转化</span>
        <span className="td-kicker-sub num">
          平均停留 {avg} · 转化率 {rate}
        </span>
      </div>
      <div className="stats-alltime-conv-body">
        <div className="stats-alltime-hero">
          <span className="stats-big sm num">{stats.converted}</span>
          <span className="stats-unit">条累计转出</span>
        </div>
        <div className="stats-dest stats-dest-inline num">
          {DEST_ICONS.map((x) => (
            <span key={x.key} className="stats-dest-item" title={x.name}>
              {x.icon}
              {d[x.key]}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
