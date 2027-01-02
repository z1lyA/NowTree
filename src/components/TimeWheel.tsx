import { useCallback, useEffect, useRef, useState } from "react";

const ITEM_HEIGHT = 30;
const VISIBLE_RADIUS = 3; // 中心上下各渲染 3 格，形成立体弧面
const FRICTION = 0.78; // 克制阻尼：带轻柔惯性但不甩飞
const SNAP_LERP = 0.28; // 柔和磁吸回弹速度
const FAST_WHEEL_WINDOW_MS = 180; // 连续快滚判定窗口
const pad2 = (n: number) => String(n).padStart(2, "0");

interface TimeWheelProps {
  max: number;
  value: number;
  ariaLabel: string;
  onChange: (val: number) => void;
}

/**
 * 2.0 灵动惯性鼓轮时间选择器（类 iOS DatePicker）：
 * - 连续浮点位置驱动 3D 弧度（rotateX / scale / opacity）+ 上下渐变遮罩
 * - 鼠标滚轮叠加动量，快滚加速、停手后顺滑惯性滑行并磁吸到整数刻度
 * - 支持鼠标按住上下拖拽并按松手速度抛甩，保留键盘方向键与点击微调
 */
export function TimeWheel({ max, value, ariaLabel, onChange }: TimeWheelProps) {
  const count = max + 1;
  const wrap = useCallback((n: number) => ((n % count) + count) % count, [count]);

  const [offset, setOffset] = useState(value);
  const offsetRef = useRef(value);
  const velRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const valueRef = useRef(value);
  const lastWheelRef = useRef<{ t: number; dir: number; streak: number }>({ t: 0, dir: 0, streak: 0 });
  const dragRef = useRef<{ active: boolean; lastY: number; lastT: number; startY: number; moved: boolean }>({
    active: false,
    lastY: 0,
    lastT: 0,
    startY: 0,
    moved: false,
  });

  const emitValue = useCallback(
    (rawOffset: number) => {
      const next = wrap(Math.round(rawOffset));
      if (next !== valueRef.current) {
        valueRef.current = next;
        onChange(next);
      }
    },
    [onChange, wrap],
  );

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startPhysics = useCallback(() => {
    if (rafRef.current !== null) return;
    const tick = () => {
      if (dragRef.current.active) {
        rafRef.current = null;
        return;
      }

      if (targetRef.current !== null) {
        const diff = targetRef.current - offsetRef.current;
        if (Math.abs(diff) < 0.008) {
          offsetRef.current = targetRef.current;
          targetRef.current = null;
          setOffset(offsetRef.current);
          emitValue(offsetRef.current);
          rafRef.current = null;
          return;
        }
        offsetRef.current += diff * SNAP_LERP;
        setOffset(offsetRef.current);
        emitValue(offsetRef.current);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      // 惯性滑行阶段
      if (Math.abs(velRef.current) > 0.015) {
        offsetRef.current += velRef.current;
        velRef.current *= FRICTION;
        setOffset(offsetRef.current);
        emitValue(offsetRef.current);
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      // 低速后磁吸到最近整数刻度
      velRef.current = 0;
      const snap = Math.round(offsetRef.current);
      const diff = snap - offsetRef.current;
      if (Math.abs(diff) < 0.008) {
        offsetRef.current = snap;
        setOffset(offsetRef.current);
        emitValue(offsetRef.current);
        rafRef.current = null;
        return;
      }
      offsetRef.current += diff * SNAP_LERP;
      setOffset(offsetRef.current);
      emitValue(offsetRef.current);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [emitValue]);

  // 外部 value 变化（如快捷预设 +15m / +1h / 整点）：沿最短循环路径平滑滚过去
  useEffect(() => {
    valueRef.current = value;
    const currentMod = wrap(Math.round(offsetRef.current));
    if (currentMod === value) return;
    let delta = value - currentMod;
    if (delta > count / 2) delta -= count;
    if (delta < -count / 2) delta += count;
    velRef.current = 0;
    targetRef.current = Math.round(offsetRef.current) + delta;
    startPhysics();
  }, [value, count, wrap, startPhysics]);

  useEffect(() => () => stopAnim(), [stopAnim]);

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    const now = performance.now();
    const lw = lastWheelRef.current;
    // 慢滚：严格走 1 格，稳稳选中任意分钟；
    // 连续快滚（180ms 内同向）才逐步放大到 2–3 格，既灵动又可控。
    const streak = now - lw.t < FAST_WHEEL_WINDOW_MS && lw.dir === dir ? Math.min(3, lw.streak + 1) : 1;
    lastWheelRef.current = { t: now, dir, streak };
    const step = streak >= 3 ? 2 : 1;
    velRef.current = 0;
    const base = targetRef.current ?? Math.round(offsetRef.current);
    targetRef.current = base + dir * step;
    startPhysics();
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    stopAnim();
    targetRef.current = null;
    velRef.current = 0;
    dragRef.current = {
      active: true,
      lastY: e.clientY,
      lastT: performance.now(),
      startY: e.clientY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d.active) return;
    const dy = d.lastY - e.clientY;
    const now = performance.now();
    const dt = Math.max(8, now - d.lastT);
    if (Math.abs(e.clientY - d.startY) > 4) d.moved = true;
    offsetRef.current += dy / ITEM_HEIGHT;
    velRef.current = (dy / ITEM_HEIGHT) * (16 / dt) * 0.85;
    d.lastY = e.clientY;
    d.lastT = now;
    setOffset(offsetRef.current);
    emitValue(offsetRef.current);
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    velRef.current = Math.max(-0.65, Math.min(0.65, velRef.current));
    startPhysics();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    let step = 0;
    if (e.key === "ArrowDown") step = 1;
    else if (e.key === "ArrowUp") step = -1;
    else if (e.key === "PageDown") step = 5;
    else if (e.key === "PageUp") step = -5;
    if (step !== 0) {
      e.preventDefault();
      velRef.current = 0;
      targetRef.current = Math.round(offsetRef.current) + step;
      startPhysics();
    }
  }

  const center = Math.round(offset);
  const visibleIndices: number[] = [];
  for (let i = center - VISIBLE_RADIUS; i <= center + VISIBLE_RADIUS; i++) {
    visibleIndices.push(i);
  }

  return (
    <div
      className="time-wheel-col"
      tabIndex={0}
      role="listbox"
      aria-label={ariaLabel}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onKeyDown={handleKeyDown}
    >
      {visibleIndices.map((idx) => {
        const d = idx - offset; // 距中心格的浮点偏移
        const absD = Math.abs(d);
        const display = wrap(idx);
        const isSelected = absD < 0.45;
        const opacity = Math.max(0.12, 1 - absD * 0.28);
        const scale = Math.max(0.76, 1 - absD * 0.085);
        const rotateX = Math.max(-62, Math.min(62, -d * 18));
        return (
          <div
            key={idx}
            role="option"
            aria-selected={isSelected}
            className={`time-wheel-item${isSelected ? " selected" : ""}`}
            style={{
              transform: `translateY(${d * ITEM_HEIGHT}px) perspective(240px) rotateX(${rotateX}deg) scale(${scale})`,
              opacity,
            }}
            onClick={() => {
              if (dragRef.current.moved) return;
              velRef.current = 0;
              targetRef.current = idx;
              startPhysics();
            }}
          >
            {pad2(display)}
          </div>
        );
      })}
    </div>
  );
}

interface ReminderTimePopoverProps {
  value: string;
  minDate: string;
  onChange: (val: string) => void;
  onClose: () => void;
}

function formatDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  return `${y}-${m}-${day}`;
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
    date: formatDateKey(d) < minDate ? minDate : formatDateKey(d),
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
        if (target.closest(".reminder-icon-btn, .reminder-trigger")) return;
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

  // 以表盘当前显示时间为基准计算快捷预设；若当前显示值早于实际现在或无效，则兜底取实际现在
  function baseTime(): Date {
    const parsed = date ? new Date(`${date}T${pad2(hour)}:${pad2(min)}:00`) : new Date(NaN);
    const now = Date.now();
    if (!Number.isFinite(parsed.getTime()) || parsed.getTime() < now) {
      return new Date(now);
    }
    return parsed;
  }

  function applyOffsetMinutes(addMinutes: number) {
    const base = new Date(baseTime().getTime() + addMinutes * 60_000);
    const nextDate = formatDateKey(base);
    const nextHour = base.getHours();
    const nextMin = base.getMinutes();
    setDate(nextDate);
    setHour(nextHour);
    setMin(nextMin);
    commit(nextDate, nextHour, nextMin);
  }

  function applyNextHour() {
    const base = baseTime();
    base.setHours(base.getHours() + 1, 0, 0, 0);
    const nextDate = formatDateKey(base);
    const nextHour = base.getHours();
    setDate(nextDate);
    setHour(nextHour);
    setMin(0);
    commit(nextDate, nextHour, 0);
  }

  return (
    <div ref={popRef} className="time-popover">
      {/* 方案 A：外部悬浮胶囊气泡——平时完全不渲染、零留白、零弹层高度抖动 */}
      {pastError && (
        <div className="time-wheel-error-bubble" role="alert" aria-live="polite">
          {pastError}
        </div>
      )}
      <div className="time-popover-presets">
        <button type="button" className="time-preset-btn" onClick={() => applyOffsetMinutes(15)}>
          +15分
        </button>
        <button type="button" className="time-preset-btn" onClick={() => applyOffsetMinutes(60)}>
          +1小时
        </button>
        <button type="button" className="time-preset-btn" onClick={applyNextHour}>
          整点
        </button>
      </div>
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
    </div>
  );
}

interface TimeOnlyPopoverProps {
  /** 本地 24 小时制 HH:mm */
  value: string;
  onChange: (hhmm: string) => void;
  onClose: () => void;
}

const TIME_ONLY_PRESETS: { label: string; hour: number; min: number }[] = [
  { label: "09:00", hour: 9, min: 0 },
  { label: "12:00", hour: 12, min: 0 },
  { label: "20:00", hour: 20, min: 0 },
];

function parseHm(value: string): { hour: number; min: number } {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (m) {
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { hour: h, min };
  }
  return { hour: 9, min: 0 };
}

/** 仅时刻（HH:mm）版惯性鼓轮弹层，复用同一套 TimeWheel 物理手感。 */
export function TimeOnlyPopover({ value, onChange, onClose }: TimeOnlyPopoverProps) {
  const init = parseHm(value);
  const [hour, setHour] = useState(init.hour);
  const [min, setMin] = useState(init.min);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocDown(e: MouseEvent) {
      const target = e.target as HTMLElement | null;
      if (popRef.current && target && !popRef.current.contains(target)) {
        if (target.closest(".cd-time-trigger")) return;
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

  function commit(nextHour: number, nextMin: number) {
    onChange(`${pad2(nextHour)}:${pad2(nextMin)}`);
  }

  return (
    <div ref={popRef} className="time-popover cd-time-popover">
      <div className="time-popover-presets">
        {TIME_ONLY_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className="time-preset-btn num"
            onClick={() => {
              setHour(p.hour);
              setMin(p.min);
              commit(p.hour, p.min);
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="time-wheels-wrap">
        <div className="time-wheels-highlight" />
        <TimeWheel
          max={23}
          value={hour}
          ariaLabel="小时"
          onChange={(h) => {
            setHour(h);
            commit(h, min);
          }}
        />
        <span className="time-wheel-colon">:</span>
        <TimeWheel
          max={59}
          value={min}
          ariaLabel="分钟"
          onChange={(m) => {
            setMin(m);
            commit(hour, m);
          }}
        />
      </div>
    </div>
  );
}
