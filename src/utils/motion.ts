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

// 弹窗遮罩与主体进出场：克制弹簧感，落在 180–220ms 区间，避免迟钝或回弹过猛
export const MODAL_OVERLAY_INITIAL = { opacity: 0 } as const;
export const MODAL_OVERLAY_ANIMATE = { opacity: 1 } as const;
export const MODAL_OVERLAY_EXIT = { opacity: 0 } as const;
export const MODAL_OVERLAY_TRANSITION: Transition = {
  duration: 0.18,
  ease: UI_EASE,
};

export const MODAL_PANEL_INITIAL = { opacity: 0, scale: 0.96, y: 6 } as const;
export const MODAL_PANEL_ANIMATE = { opacity: 1, scale: 1, y: 0 } as const;
export const MODAL_PANEL_EXIT = { opacity: 0, scale: 0.96, y: 4 } as const;
export const MODAL_PANEL_TRANSITION: Transition = {
  opacity: { duration: 0.18, ease: UI_EASE },
  scale: { type: "spring", stiffness: 520, damping: 36, mass: 0.72 },
  y: { type: "spring", stiffness: 520, damping: 36, mass: 0.72 },
};

// SegmentedControl 胶囊滑块 layoutId 滑动弹簧
export const SEG_THUMB_SPRING: Transition = {
  type: "spring",
  stiffness: 520,
  damping: 38,
  mass: 0.62,
};

// BatchBar 底部毛玻璃胶囊弹性浮入/退场（横向居中由外层 anchor 处理，避免 transform 冲突）
export const BATCH_BAR_INITIAL = { opacity: 0, y: 18, scale: 0.94 } as const;
export const BATCH_BAR_ANIMATE = { opacity: 1, y: 0, scale: 1 } as const;
export const BATCH_BAR_EXIT = { opacity: 0, y: 14, scale: 0.96 } as const;
export const BATCH_BAR_TRANSITION: Transition = {
  opacity: { duration: 0.16, ease: UI_EASE },
  y: { type: "spring", stiffness: 460, damping: 30, mass: 0.72 },
  scale: { type: "spring", stiffness: 460, damping: 30, mass: 0.72 },
};
