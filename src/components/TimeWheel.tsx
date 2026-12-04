import { useEffect, useRef, useState } from "react";

const ITEM_HEIGHT = 32;
const WHEEL_THRESHOLD_PX = 28;
const WHEEL_COOLDOWN_MS = 15;
const pad2 = (n: number) => String(n).padStart(2, "0");

interface TimeWheelProps {
  max: number;
  value: number;
  ariaLabel: string;
  onChange: (val: number) => void;
}

/**
 * 自建单列时间滚轮（G14）：
 * - 禁用原生滚动惯性（overflow: hidden + translateY），位置由组件精确控制
 * - 滚轮：28px 阈值 + 35ms 步进冷却，兼顾轻快手感与防连跳
 * - 边界策略：到头回绕（如 23→00、00→23、59→00、00→59）
 */
export function TimeWheel({ max, value, ariaLabel, onChange }: TimeWheelProps) {
  const valueRef = useRef(value);
  valueRef.current = value;

  const wheelAccRef = useRef(0);
  const lastWheelAtRef = useRef(0);

  const count = max + 1;
  const wrap = (n: number) => ((n % count) + count) % count;

  function stepBy(delta: number) {
    const next = wrap(valueRef.current + delta);
    if (next !== valueRef.current) {
      valueRef.current = next;
      onChange(next);
    }
  }

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const now = performance.now();
    if (now - lastWheelAtRef.current < WHEEL_COOLDOWN_MS) return;

    const threshold = e.deltaMode === 0 ? WHEEL_THRESHOLD_PX : 2;
    wheelAccRef.current += e.deltaY;
    if (Math.abs(wheelAccRef.current) >= threshold) {
      const step = wheelAccRef.current > 0 ? 1 : -1;
      wheelAccRef.current = 0;
      lastWheelAtRef.current = now;
      stepBy(step);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    let step = 0;
    if (e.key === "ArrowDown") step = 1;
    else if (e.key === "ArrowUp") step = -1;
    else if (e.key === "PageDown") step = 5;
    else if (e.key === "PageUp") step = -5;
    if (step !== 0) {
      e.preventDefault();
      stepBy(step);
    }
  }

  const items = Array.from({ length: count }, (_, i) => i);

  return (
    <div
      className="time-wheel-col"
      tabIndex={0}
      role="listbox"
      aria-label={ariaLabel}
      onWheel={handleWheel}
      onKeyDown={handleKeyDown}
    >
      <div
        className="time-wheel-track"
        style={{ transform: `translateY(${-value * ITEM_HEIGHT}px)` }}
      >
        <div className="time-wheel-pad" />
        {items.map((i) => (
          <div
            key={i}
            role="option"
            aria-selected={i === value}
            className={`time-wheel-item${i === value ? " selected" : ""}`}
            onClick={() => {
              if (i !== value) onChange(i);
            }}
          >
            {pad2(i)}
          </div>
        ))}
        <div className="time-wheel-pad" />
      </div>
    </div>
  );
}

interface ReminderTimePopoverProps {
  value: string;
  minDate: string;
  onChange: (val: string) => void;
  onClose: () => void;
}

function parseInitial(value: string, minDate: string): { date: string; hour: number; min: number } {
  if (value && value.includes("T")) {
    const [d, hm] = value.split("T");
    const [hStr, mStr] = (hm ?? "").split(":");
    const h = Number(hStr);
    const m = Number(mStr);
    if (d && Number.isInteger(h) && Number.isInteger(m)) {
      return { date: d, hour: h, min: m };
    }
  }
  const d = new Date(Date.now() + 5 * 60_000);
  return {
    date: minDate,
    hour: d.getHours(),
    min: d.getMinutes(),
  };
}

export function ReminderTimePopover({
  value,
  minDate,
  onChange,
  onClose,
}: ReminderTimePopoverProps) {
  const init = parseInitial(value, minDate);
  const [date, setDate] = useState(init.date);
  const [hour, setHour] = useState(init.hour);
  const [min, setMin] = useState(init.min);
  const [pastError, setPastError] = useState("");
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (popRef.current && target && !popRef.current.contains(target)) {
        if (target.closest(".reminder-icon-btn")) return;
        onClose();
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    }
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [onClose]);

  function commit(nextDate: string, nextHour: number, nextMin: number) {
    if (!nextDate) return;
    const candidate = `${nextDate}T${pad2(nextHour)}:${pad2(nextMin)}`;
    if (new Date(candidate).getTime() <= Date.now()) {
      setPastError("不能早于当前时间");
      return;
    }
    setPastError("");
    onChange(candidate);
  }

  return (
    <div ref={popRef} className="time-popover">
      <input
        type="date"
        className="time-popover-date"
        value={date}
        min={minDate}
        onChange={(e) => {
          const d = e.target.value;
          setDate(d);
          commit(d, hour, min);
        }}
      />
      <div className="time-wheels-wrap">
        <div className="time-wheels-highlight" />
        <TimeWheel
          max={23}
          value={hour}
          ariaLabel="小时"
          onChange={(h) => {
            setHour(h);
            commit(date, h, min);
          }}
        />
        <span className="time-wheel-colon">:</span>
        <TimeWheel
          max={59}
          value={min}
          ariaLabel="分钟"
          onChange={(m) => {
            setMin(m);
            commit(date, hour, m);
          }}
        />
      </div>
      {pastError && <div className="time-wheel-error">{pastError}</div>}
    </div>
  );
}
