// 1.4.0：月格组件。月视图（带日期数字的大格）与年视图（12 个迷你月）共用同一份网格逻辑。
// 没有数据的日期只留空：月视图画淡化的日期数字、不上底色；年视图什么都不画（灰格等于说谎）。
import type { CSSProperties } from "react";
import type { Transaction } from "../../types/transaction";
import { buildMonthGrid, heatLevel } from "../../services/statsService";
import type { PopoverTarget } from "./HeatPopover";

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];

export default function MonthGrid({
  year,
  month0,
  buckets,
  todayKey,
  compact = false,
  activeKey,
  onPick,
  onHover,
  onLeave,
}: {
  year: number;
  month0: number;
  buckets: Map<string, Transaction[]>;
  todayKey: string;
  /** true = 年视图里的迷你月：不显示日期数字与星期行。 */
  compact?: boolean;
  activeKey: string | null;
  onPick: (t: PopoverTarget) => void;
  onHover: (t: PopoverTarget, x: number, y: number) => void;
  onLeave: () => void;
}) {
  const cells = buildMonthGrid(year, month0);
  const weeks = Math.ceil(cells.length / 7);
  return (
    <div
      className={"month-grid" + (compact ? " compact" : "")}
      style={compact ? undefined : ({ "--weeks": weeks } as CSSProperties)}
    >
      {!compact && WEEKDAYS.map((w) => <div key={w} className="month-wd">{w}</div>)}
      {cells.map((c, i) => {
        if (!c) return <div key={`pad-${i}`} />;
        const items = buckets.get(c.dayKey) ?? [];
        const count = items.length;
        const future = c.dayKey > todayKey;
        const title = `${month0 + 1} 月 ${c.day} 日 · ${count} 条`;
        if (count === 0) {
          // 无数据：不是按钮，不响应
          return (
            <div
              key={c.dayKey}
              className={
                "month-day no-data" +
                (future ? " future" : "") +
                (c.dayKey === todayKey ? " today" : "")
              }
            >
              {compact ? null : c.day}
            </div>
          );
        }
        const buildTarget = (el: HTMLElement): PopoverTarget => ({
          key: c.dayKey,
          anchor: el.getBoundingClientRect(),
          title,
          items,
        });
        return (
          <button
            key={c.dayKey}
            type="button"
            data-heat-cell
            className={
              `month-day heat-cell heat-l${heatLevel(count)}` +
              (c.dayKey === todayKey ? " today" : "") +
              (activeKey === c.dayKey ? " active" : "")
            }
            aria-label={title}
            onMouseEnter={(e) => onHover(buildTarget(e.currentTarget), e.clientX, e.clientY)}
            onMouseLeave={onLeave}
            onClick={(e) => onPick(buildTarget(e.currentTarget))}
          >
            {compact ? null : c.day}
          </button>
        );
      })}
    </div>
  );
}
