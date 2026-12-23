// 1.4.0 / 1.5.0：今日时段热力（竖排时间轴，与月/年热力日历并排）。
// 休息段（0 点到早起点）占略高一格，其后逐小时一行；
// 缝隙和刻度都取自用户的「时段分界线」设置，所以不写死 6/13/18。
import { useMemo } from "react";
import type { Transaction } from "../../types/transaction";
import { buildHourCells, heatLevel } from "../../services/statsService";
import { getSlotBounds } from "../../utils/slotBounds";
import type { PopoverTarget } from "./HeatPopover";

const pad2 = (n: number) => String(n).padStart(2, "0");

export default function HourStrip({
  todayRows,
  activeKey,
  onPick,
  onHover,
  onLeave,
}: {
  todayRows: Transaction[];
  activeKey: string | null;
  onPick: (t: PopoverTarget) => void;
  onHover: (t: PopoverTarget, x: number, y: number) => void;
  onLeave: () => void;
}) {
  const bounds = getSlotBounds();
  const cells = useMemo(
    () => buildHourCells(todayRows, bounds),
    // 分界线存在 localStorage，改完回到本页才会重新挂载，这里依赖三个数值即可
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayRows, bounds.morningStart, bounds.noonStart, bounds.eveningStart],
  );
  const tickHours = new Set([bounds.morningStart, bounds.noonStart, bounds.eveningStart]);

  return (
    <div className="hour-strip" role="list" aria-label="今日时段">
      {cells.map((c) => {
        const key = `hour-${c.startHour}`;
        const count = c.items.length;
        // 时段分界处留一条缝：休息段与早之间、午、晚各一条
        const gap = !c.isRest && tickHours.has(c.startHour);
        const title = `${pad2(c.startHour)}:00–${pad2(c.endHour % 24)}:00 · ${count} 条`;
        const buildTarget = (el: HTMLElement): PopoverTarget => ({
          key,
          anchor: el.getBoundingClientRect(),
          title,
          items: c.items,
        });
        return (
          <div
            key={key}
            role="listitem"
            className={"hour-row" + (c.isRest ? " rest" : "") + (gap ? " gap" : "")}
          >
            <span className="hour-tick num">
              {c.isRest ? "休" : tickHours.has(c.startHour) ? c.startHour : ""}
            </span>
            <button
              type="button"
              data-heat-cell
              className={`heat-cell heat-l${heatLevel(count)}` + (activeKey === key ? " active" : "")}
              aria-label={title}
              disabled={count === 0}
              onMouseEnter={(e) => onHover(buildTarget(e.currentTarget), e.clientX, e.clientY)}
              onMouseLeave={onLeave}
              onClick={(e) => onPick(buildTarget(e.currentTarget))}
            />
          </div>
        );
      })}
    </div>
  );
}
