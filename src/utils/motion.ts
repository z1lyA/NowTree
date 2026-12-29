// 1.7.0：全站列表与视图微交互共享动效参数。
// 高频增删/排序/切换控制在 150ms 内，避免拖慢操作节奏或产生眩晕位移；
// 拖拽进行中由调用方传 layout={false}，保证 hitRowUnshifted 的矩形还原零抖动。
import type { Transition } from "framer-motion";

export const UI_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const ROW_INITIAL = { opacity: 0, y: 4 } as const;
export const ROW_ANIMATE = { opacity: 1, y: 0 } as const;
export const ROW_EXIT = { opacity: 0, scale: 0.98 } as const;

export const ROW_TRANSITION: Transition = {
  opacity: { duration: 0.13, ease: UI_EASE },
  y: { duration: 0.14, ease: UI_EASE },
  scale: { duration: 0.11, ease: UI_EASE },
  layout: { type: "spring", stiffness: 560, damping: 42, mass: 0.55 },
};

export const SLOT_FADE_TRANSITION: Transition = {
  duration: 0.14,
  ease: UI_EASE,
};

export const CHECK_POP_SPRING: Transition = {
  type: "spring",
  stiffness: 620,
  damping: 26,
};
