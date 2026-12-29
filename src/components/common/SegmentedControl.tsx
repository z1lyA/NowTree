// 2.0：唯一的分段切换器，用于合并全站 5 套各自实现的分段器（习惯周期、历史筛选、
// Stats 月/年、提醒个性化等）。语义按单选组处理：role="radiogroup" + role="radio" + aria-checked，
// 采用「漫游 tabindex」——整组只占一个 Tab 停靠点，方向键在选项间移动并即时选中。
import { useId, useRef, type KeyboardEvent } from "react";
import { motion } from "framer-motion";
import { SEG_THUMB_SPRING } from "../../utils/motion";

export interface SegmentOption<T extends string | number> {
  value: T;
  label: string;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string | number> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string; // 整组的可访问名称（如「统计范围」）
  size?: "sm" | "md";
  stretch?: boolean; // 选项是否均分撑满容器宽度
  className?: string;
}

export default function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
  size = "md",
  stretch = false,
  className,
}: SegmentedControlProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const thumbId = `ui-seg-thumb-${useId()}`;
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);

  function move(from: number, step: 1 | -1) {
    if (enabled.length === 0) return;
    const pos = enabled.indexOf(from);
    const nextIdx = enabled[(pos + step + enabled.length) % enabled.length];
    refs.current[nextIdx]?.focus();
    onChange(options[nextIdx].value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      move(idx, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      move(idx, -1);
    }
  }

  // 当前值不在选项里时，让第一个可用项承担 Tab 停靠点，保证组件始终可被键盘到达
  const hasSelected = options.some((o) => o.value === value && !o.disabled);
  const cls = [
    "ui-seg",
    `ui-seg-${size}`,
    stretch ? "ui-seg-stretch" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={cls} role="radiogroup" aria-label={ariaLabel}>
      {options.map((o, i) => {
        const checked = o.value === value;
        const tabStop = hasSelected ? checked : i === enabled[0];
        return (
          <button
            key={String(o.value)}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={tabStop ? 0 : -1}
            disabled={o.disabled}
            title={o.title}
            className={checked ? "ui-seg-item on" : "ui-seg-item"}
            onClick={() => {
              if (!checked) onChange(o.value);
            }}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {checked && (
              <motion.span
                layoutId={thumbId}
                className="ui-seg-thumb"
                transition={SEG_THUMB_SPRING}
                aria-hidden="true"
              />
            )}
            <span className="ui-seg-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
