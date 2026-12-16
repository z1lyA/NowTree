// 1.4.0：热力格点击后的就地浮层。锚在被点的格子旁边，不跳页。
// 关闭方式：Esc / 点外部 / 再点同一格（后者由格子自己的 toggle 处理，这里点到格子时不抢着关）。
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Transaction } from "../../types/transaction";
import { historyTimestampOf } from "../../services/historyService";

export interface PopoverTarget {
  /** 同一格的稳定标识，用来判断「再点同一格」。 */
  key: string;
  anchor: DOMRect;
  title: string;
  items: Transaction[];
}

const GAP = 3;
const MARGIN = 8;

function hhmm(t: Transaction): string {
  const d = historyTimestampOf(t);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function pointInPolygon(px: number, py: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Floating UI 经典 Safe Triangle（安全走廊）：
 * 鼠标从锚点格子向浮层移动时，在格子与浮层之间形成一个梯形走廊；
 * 只要光标在这个走廊或浮层内，就冻结相邻格子的 hover 切换，让鼠标穿过下方格子直接进浮层。
 */
export function inSafeCorridor(px: number, py: number, anchor: RectLike, pop: RectLike): boolean {
  if (px >= pop.left && px <= pop.right && py >= pop.top && py <= pop.bottom) return true;
  if (pop.top >= anchor.bottom) {
    // 浮层在格子下方：仅保护「格子底边以下（py > anchor.bottom）」到浮层顶边的梯形通道，
    // 确保同行左右相邻格子（py <= anchor.bottom）100% 不被拦截，横向扫格子零延迟切换。
    if (py <= anchor.bottom) return false;
    return pointInPolygon(px, py, [
      [anchor.left - 2, anchor.bottom],
      [anchor.right + 2, anchor.bottom],
      [pop.right + 4, pop.top + 4],
      [pop.left - 4, pop.top + 4],
    ]);
  }
  // 浮层在格子上方：仅保护「格子顶边以上（py < anchor.top）」到浮层底边的通道
  if (py >= anchor.top) return false;
  return pointInPolygon(px, py, [
    [anchor.left - 2, anchor.top],
    [anchor.right + 2, anchor.top],
    [pop.right + 4, pop.bottom - 4],
    [pop.left - 4, pop.bottom - 4],
  ]);
}

export default function HeatPopover({
  target,
  onClose,
  onMouseEnter,
  onMouseLeave,
  onRect,
}: {
  target: PopoverTarget;
  onClose: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  onRect?: (rect: DOMRect | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // 量完自身尺寸再定位：默认贴在格子下方左对齐；下方放不下就翻到上方；左右始终夹在视口内。
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    const a = target.anchor;
    let top = a.bottom + GAP;
    if (top + height > window.innerHeight - MARGIN) top = a.top - GAP - height;
    top = Math.max(MARGIN, top);
    let left = a.left;
    left = Math.min(left, window.innerWidth - width - MARGIN);
    left = Math.max(MARGIN, left);
    setPos({ left, top });
    onRect?.(new DOMRect(left, top, width, height));
    return () => onRect?.(null);
  }, [target, onRect]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    const onDown = (e: PointerEvent) => {
      const node = e.target as Element | null;
      if (!node) return;
      if (ref.current?.contains(node)) return;
      if (node.closest("[data-heat-cell]")) return; // 交给格子的 toggle
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className="heat-popover"
      role="dialog"
      aria-label={target.title}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="heat-popover-head">{target.title}</div>
      <ul className="heat-popover-list">
        {target.items.map((t) => (
          <li key={t.id}>
            <span className="heat-popover-title">{t.title}</span>
            <span className="heat-popover-time">{hhmm(t)}</span>
          </li>
        ))}
      </ul>
    </div>,
    document.body,
  );
}
