// 1.7.0：博物志精绘尤加利树（Botanical Plate · Eucalyptus cinerea）SVG 组件。
// 视觉基准：Materials/ui-exploration/05-树方案-swarm探索/dir1-botanical.html
// 核心约定：
//   - viewBox="0 0 176 132"（精确 4:3），不对称柔弧树干 + 根爪入影 + 3 级错落拱弧分枝；
//   - 银圆/微卵尤加利叶严格满足 u <= branch.localT（数学防浮空），4 层遮挡夹住枝干与花苞；
//   - height >= 0.65 显现萼托 + 辐射蜡金细蕊伞状花苞；doneCount > fullI 抽出嫩梢与最多 5 件落果/落叶；
//   - 克制三时段氛围（无大光晕 / 无朝霞带 / 无光束）：
//       morning        → 左上小巧晨日 + 栖息于上层叶尖的浅天蓝圆点晨露
//       noon           → 右上小巧暖金日 + 轻薄水平雾云微飘
//       evening / rest → 右上掩码弯月 + 暖金萤火缓慢呼吸飘动
//   - 全部颜色走 src/styles/index.css 主题变量（深/浅仅由 data-theme 驱动）；
//   - 预留可选 species 接口（1.7.0 仅落地 eucalyptus）；
//   - 动效统一走 framer-motion，尊重根部 <MotionConfig reducedMotion="user"> 与 useReducedMotion()。
import { useId, useLayoutEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "framer-motion";
import {
  TREE_CONFIG,
  ambientSceneOfSlot,
  type TreeAmbientScene,
  type TreeGrowth,
} from "../services/treeService";
import type { ClockSlot } from "../utils/clock";

export type TreeSpeciesId = "eucalyptus";

interface LeafToneSpec {
  lo: string;
  hi: string;
  edge: string;
  vein: string;
}

type ShadeKey = 0 | 1 | 2 | 3 | "silver" | "olive" | "flush" | "flushTip";

/** 可扩展树种外观定义（1.7.0 仅内置 eucalyptus；后续可按月注册不同色阶与冠形）。 */
export interface TreeSpeciesSpec {
  id: TreeSpeciesId;
  bark: string;
  barkDark: string;
  barkLight: string;
  barkGrain: string;
  barkHiStroke: string;
  petiole: string;
  calyx: string;
  bloom: string;
  bloomHi: string;
  fallenHi: string;
  leaves: Record<ShadeKey, LeafToneSpec>;
  /** 预留冠形缩放系数（默认 1 / 1）。 */
  canopyScaleX?: number;
  canopyScaleY?: number;
}

export const DEFAULT_EUCALYPTUS_SPECIES: TreeSpeciesSpec = {
  id: "eucalyptus",
  bark: "var(--tree-bark)",
  barkDark: "var(--tree-bark-dark)",
  barkLight: "var(--tree-bark-light)",
  barkGrain: "var(--tree-bark-grain)",
  barkHiStroke: "var(--tree-bark-hi-stroke)",
  petiole: "var(--tree-petiole)",
  calyx: "var(--tree-calyx)",
  bloom: "var(--tree-bloom)",
  bloomHi: "var(--tree-bloom-hi)",
  fallenHi: "var(--tree-fallen-hi)",
  leaves: {
    0: {
      lo: "var(--tree-leaf-0-lo)",
      hi: "var(--tree-leaf-0-hi)",
      edge: "var(--tree-leaf-0-edge)",
      vein: "var(--tree-leaf-0-vein)",
    },
    1: {
      lo: "var(--tree-leaf-1-lo)",
      hi: "var(--tree-leaf-1-hi)",
      edge: "var(--tree-leaf-1-edge)",
      vein: "var(--tree-leaf-1-vein)",
    },
    2: {
      lo: "var(--tree-leaf-2-lo)",
      hi: "var(--tree-leaf-2-hi)",
      edge: "var(--tree-leaf-2-edge)",
      vein: "var(--tree-leaf-2-vein)",
    },
    3: {
      lo: "var(--tree-leaf-3-lo)",
      hi: "var(--tree-leaf-3-hi)",
      edge: "var(--tree-leaf-3-edge)",
      vein: "var(--tree-leaf-3-vein)",
    },
    silver: {
      lo: "var(--tree-silver-lo)",
      hi: "var(--tree-silver-hi)",
      edge: "var(--tree-silver-edge)",
      vein: "var(--tree-silver-vein)",
    },
    olive: {
      lo: "var(--tree-olive-lo)",
      hi: "var(--tree-olive-hi)",
      edge: "var(--tree-olive-edge)",
      vein: "var(--tree-olive-vein)",
    },
    flush: {
      lo: "var(--tree-flush-lo)",
      hi: "var(--tree-flush-hi)",
      edge: "var(--tree-flush-edge)",
      vein: "var(--tree-flush-vein)",
    },
    flushTip: {
      lo: "var(--tree-flushtip-lo)",
      hi: "var(--tree-flushtip-hi)",
      edge: "var(--tree-flushtip-edge)",
      vein: "var(--tree-flushtip-vein)",
    },
  },
  canopyScaleX: 1,
  canopyScaleY: 1,
};

const SPECIES_REGISTRY: Record<TreeSpeciesId, TreeSpeciesSpec> = {
  eucalyptus: DEFAULT_EUCALYPTUS_SPECIES,
};

function resolveSpecies(species?: TreeSpeciesId | TreeSpeciesSpec): TreeSpeciesSpec {
  if (!species) return DEFAULT_EUCALYPTUS_SPECIES;
  return typeof species === "string" ? SPECIES_REGISTRY[species] : species;
}

export interface EucalyptusTreeProps {
  growth: TreeGrowth;
  /** 当月有效完成件数（用于驱动超过 fullI 后的丰盈嫩梢与落果/落叶）。 */
  doneCount: number;
  width?: number;
  height?: number;
  /** 可调满叶件数基准，默认取 TREE_CONFIG.fullI（100）。 */
  fullI?: number;
  /** 当前时钟时段（morning / noon / evening / rest）；仅在 showAmbient=true 时呈现对应克制氛围。 */
  ambientSlot?: ClockSlot;
  /** 是否点亮氛围层（仅当月且今日当前时段内有 >= 1 条已完成记录时传 true；往月林子传 false）。 */
  showAmbient?: boolean;
  /** 完成任意事务（普通事务或习惯）时递增，触发树体轻量弹簧摇曳（避免初始挂载与撤销误播）。 */
  pulseKey?: number;
  /** 氛围层再次点亮脉冲触发键（保持点亮态递增时触发轻柔呼吸脉冲）。 */
  ambientPulseKey?: number;
  /** 预留树种接口（默认博物志精绘尤加利）。 */
  species?: TreeSpeciesId | TreeSpeciesSpec;
  ariaLabel?: string;
  className?: string;
}

type Cubic = readonly [number, number, number, number, number, number, number, number];
interface Pt {
  x: number;
  y: number;
}

interface BranchSpec {
  id: string;
  parent: string;
  level: 1 | 2;
  attach: number;
  span: number;
  dx: number;
  dy: number;
  ax: number;
  ay: number;
  w0: number;
  w1: number;
  flushOnly?: boolean;
}

interface BranchNode {
  id: string;
  level: 0 | 1 | 2;
  flushOnly: boolean;
  fullCurve: Cubic;
  nowCurve: Cubic;
  localT: number;
  w0: number;
  w1: number;
  flare: number;
  grow: number;
}

interface LeafItem {
  key: string;
  branchId: string;
  u: number;
  angleDeg: number;
  petiole: number;
  len: number;
  widthRatio: number;
  curve: number;
  layer: 0 | 1 | 2 | 3;
  shadeKey: ShadeKey;
  order: number;
  vein: boolean;
  reveal: number;
}

interface RenderedLeaf {
  key: string;
  ax: number;
  ay: number;
  petEndX: number;
  petEndY: number;
  bladeD: string;
  veinD: string | null;
  subVeinD: string | null;
  shadeKey: ShadeKey;
  layer: 0 | 1 | 2 | 3;
  tip: Pt;
}

interface RenderedStamen {
  key: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  hi: boolean;
}

interface RenderedBud {
  key: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  calyxX: number;
  calyxY: number;
  calyxRx: number;
  calyxRy: number;
  rCap: number;
  stamens: RenderedStamen[];
}

const BASE_X = 87;
const BASE_Y = 114.6;
const TRUNK_FULL: Cubic = [87, 114.6, 80, 88, 95, 58, 86.5, 29];

const SHADE_KEYS: readonly ShadeKey[] = [0, 1, 2, 3, "silver", "olive", "flush", "flushTip"];

const PRIMARY_BRANCHES: readonly BranchSpec[] = [
  { id: "L1", parent: "T", level: 1, attach: 0.42, span: 0.28, dx: -38, dy: -16, ax: -10, ay: 4, w0: 3.1, w1: 0.74 },
  { id: "R1", parent: "T", level: 1, attach: 0.48, span: 0.28, dx: 39, dy: -20, ax: 9, ay: 4, w0: 2.9, w1: 0.70 },
  { id: "L2", parent: "T", level: 1, attach: 0.59, span: 0.22, dx: -28, dy: -24, ax: -8, ay: 0, w0: 2.25, w1: 0.62 },
  { id: "R2", parent: "T", level: 1, attach: 0.66, span: 0.20, dx: 28, dy: -21, ax: 7, ay: -1, w0: 2.0, w1: 0.58 },
  { id: "L3", parent: "T", level: 1, attach: 0.76, span: 0.16, dx: -17, dy: -15, ax: -4, ay: -2, w0: 1.5, w1: 0.50 },
  { id: "R3", parent: "T", level: 1, attach: 0.83, span: 0.13, dx: 15, dy: -12, ax: 3, ay: -2, w0: 1.35, w1: 0.48 },
];

const SECONDARY_BRANCHES: readonly BranchSpec[] = [
  { id: "L1a", parent: "L1", level: 2, attach: 0.40, span: 0.42, dx: -13, dy: -17, ax: -3, ay: -2, w0: 1.3, w1: 0.44 },
  { id: "L1b", parent: "L1", level: 2, attach: 0.68, span: 0.30, dx: -12, dy: 4, ax: -3, ay: 3, w0: 1.05, w1: 0.38 },
  { id: "R1a", parent: "R1", level: 2, attach: 0.44, span: 0.42, dx: 15, dy: -18, ax: 4, ay: -2, w0: 1.3, w1: 0.44 },
  { id: "R1b", parent: "R1", level: 2, attach: 0.69, span: 0.29, dx: 12, dy: 5, ax: 4, ay: 3, w0: 1.05, w1: 0.38 },
  { id: "L2a", parent: "L2", level: 2, attach: 0.50, span: 0.40, dx: -11, dy: -12, ax: -2, ay: -2, w0: 1.0, w1: 0.40 },
  { id: "R2a", parent: "R2", level: 2, attach: 0.52, span: 0.38, dx: 12, dy: -11, ax: 2, ay: -2, w0: 1.0, w1: 0.40 },
  { id: "L3a", parent: "L3", level: 2, attach: 0.52, span: 0.36, dx: -4, dy: -11, ax: -2, ay: -1, w0: 0.88, w1: 0.36 },
];

const FLUSH_BRANCHES: readonly BranchSpec[] = [
  { id: "FL1", parent: "L1", level: 2, attach: 0.87, span: 0.13, dx: -10, dy: -11, ax: -2, ay: -1, w0: 0.72, w1: 0.30, flushOnly: true },
  { id: "FR1", parent: "R1", level: 2, attach: 0.88, span: 0.12, dx: 11, dy: -11, ax: 2, ay: -1, w0: 0.72, w1: 0.30, flushOnly: true },
  { id: "FL2", parent: "L2", level: 2, attach: 0.86, span: 0.14, dx: -8, dy: -10, ax: -1, ay: -1, w0: 0.70, w1: 0.28, flushOnly: true },
  { id: "FT", parent: "T", level: 2, attach: 0.94, span: 0.06, dx: 4, dy: -10, ax: -2, ay: -1, w0: 0.74, w1: 0.28, flushOnly: true },
];

const SPROUT_LEAVES: readonly [number, number, number, number, number, number, 0 | 1 | 2 | 3, ShadeKey, number][] = [
  [0.21, -50, 2.0, 12.6, 0.68, -0.06, 2, 2, 0.005],
  [0.23, 52, 2.0, 12.2, 0.66, 0.06, 3, 3, 0.010],
  [0.30, -34, 1.8, 10.6, 0.64, -0.04, 1, "silver", 0.025],
  [0.32, 36, 1.8, 10.4, 0.62, 0.05, 2, 2, 0.035],
  [0.36, -6, 1.4, 9.8, 0.58, -0.04, 3, 3, 0.045],
];

const SPRAYS: readonly {
  id: string;
  u0: number;
  u1: number;
  pairs: number;
  len: number;
  wr: number;
  o0: number;
  oSpan: number;
  sh: 0 | 1 | 2;
}[] = [
  { id: "L1", u0: 0.22, u1: 0.99, pairs: 6, len: 11.4, wr: 0.62, o0: 0.12, oSpan: 0.58, sh: 1 },
  { id: "R1", u0: 0.22, u1: 0.99, pairs: 6, len: 11.6, wr: 0.62, o0: 0.13, oSpan: 0.60, sh: 1 },
  { id: "L2", u0: 0.20, u1: 0.99, pairs: 5, len: 10.8, wr: 0.60, o0: 0.22, oSpan: 0.56, sh: 1 },
  { id: "R2", u0: 0.20, u1: 0.99, pairs: 5, len: 10.6, wr: 0.60, o0: 0.26, oSpan: 0.56, sh: 2 },
  { id: "L3", u0: 0.24, u1: 0.99, pairs: 4, len: 10.0, wr: 0.58, o0: 0.42, oSpan: 0.48, sh: 2 },
  { id: "R3", u0: 0.24, u1: 0.99, pairs: 4, len: 9.8, wr: 0.58, o0: 0.48, oSpan: 0.44, sh: 2 },
  { id: "L1a", u0: 0.26, u1: 0.99, pairs: 3, len: 10.2, wr: 0.58, o0: 0.54, oSpan: 0.36, sh: 2 },
  { id: "L1b", u0: 0.28, u1: 0.99, pairs: 3, len: 9.6, wr: 0.60, o0: 0.64, oSpan: 0.32, sh: 0 },
  { id: "R1a", u0: 0.26, u1: 0.99, pairs: 3, len: 10.2, wr: 0.58, o0: 0.56, oSpan: 0.36, sh: 2 },
  { id: "R1b", u0: 0.28, u1: 0.99, pairs: 3, len: 9.6, wr: 0.60, o0: 0.66, oSpan: 0.30, sh: 0 },
  { id: "L2a", u0: 0.28, u1: 0.99, pairs: 3, len: 9.4, wr: 0.56, o0: 0.70, oSpan: 0.26, sh: 2 },
  { id: "R2a", u0: 0.28, u1: 0.99, pairs: 3, len: 9.4, wr: 0.56, o0: 0.72, oSpan: 0.25, sh: 2 },
  { id: "L3a", u0: 0.32, u1: 0.99, pairs: 2, len: 8.8, wr: 0.56, o0: 0.78, oSpan: 0.20, sh: 2 },
  { id: "T", u0: 0.60, u1: 0.99, pairs: 3, len: 10.2, wr: 0.60, o0: 0.24, oSpan: 0.52, sh: 2 },
];

const FLUSH_LEAVES: readonly [string, number, number, number, number, number, number, 3, ShadeKey, number][] = [
  ["FL1", 0.35, -48, 1.4, 8.6, 0.56, -0.05, 3, "flush", 1],
  ["FL1", 0.68, 44, 1.3, 8.2, 0.54, 0.05, 3, "flush", 3],
  ["FL1", 0.98, -4, 1.2, 9.0, 0.52, -0.04, 3, "flushTip", 6],
  ["FR1", 0.36, 48, 1.4, 8.6, 0.56, 0.05, 3, "flush", 2],
  ["FR1", 0.70, -44, 1.3, 8.2, 0.54, -0.05, 3, "flush", 4],
  ["FR1", 0.98, 6, 1.2, 9.0, 0.52, 0.04, 3, "flushTip", 7],
  ["FL2", 0.40, -42, 1.3, 8.2, 0.54, -0.05, 3, "flush", 5],
  ["FL2", 0.75, 42, 1.2, 7.8, 0.52, 0.04, 3, "flush", 8],
  ["FL2", 0.98, -6, 1.2, 8.6, 0.50, -0.04, 3, "flushTip", 10],
  ["FT", 0.34, -44, 1.3, 8.0, 0.54, -0.04, 3, "flush", 4],
  ["FT", 0.66, 42, 1.3, 8.2, 0.52, 0.05, 3, "flush", 8],
  ["FT", 0.98, 2, 1.2, 8.8, 0.50, -0.03, 3, "flushTip", 12],
];

const BLOOM_CLUSTERS: readonly { branch: string; u: number; side: number; thresh: number; count: number }[] = [
  { branch: "L1", u: 0.72, side: 1, thresh: 0.65, count: 3 },
  { branch: "R1", u: 0.76, side: -1, thresh: 0.68, count: 3 },
  { branch: "L2", u: 0.78, side: 1, thresh: 0.73, count: 2 },
  { branch: "R2", u: 0.74, side: -1, thresh: 0.77, count: 2 },
  { branch: "L3", u: 0.70, side: 1, thresh: 0.83, count: 2 },
  { branch: "R3", u: 0.72, side: -1, thresh: 0.86, count: 2 },
  { branch: "L1a", u: 0.68, side: 1, thresh: 0.90, count: 2 },
  { branch: "R1a", u: 0.66, side: -1, thresh: 0.93, count: 2 },
];

const FALLEN_ITEMS: readonly { x: number; y: number; r: number; type: "cap" | "leaf"; overflowAt: number; rot: number }[] = [
  { x: 63, y: 115.6, r: 2.0, type: "cap", overflowAt: 2, rot: -18 },
  { x: 108, y: 115.5, r: 2.1, type: "cap", overflowAt: 5, rot: 22 },
  { x: 72, y: 116.8, r: 4.4, type: "leaf", overflowAt: 8, rot: -10 },
  { x: 99, y: 116.7, r: 1.9, type: "cap", overflowAt: 11, rot: 14 },
  { x: 54, y: 116.4, r: 4.1, type: "leaf", overflowAt: 15, rot: 158 },
];

const FIREFLIES: readonly { x: number; y: number; r: number; oScale: number; haloScale: number; dur: number; delay: number }[] = [
  { x: 39, y: 56, r: 1.0, oScale: 1.0, haloScale: 1.0, dur: 3.6, delay: 0 },
  { x: 134, y: 50, r: 0.9, oScale: 0.92, haloScale: 0.92, dur: 4.3, delay: 1.1 },
  { x: 125, y: 84, r: 0.76, oScale: 0.72, haloScale: 0.7, dur: 3.2, delay: 1.9 },
];

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const fmt = (n: number) => n.toFixed(2);
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function bezPt(c: Cubic, t: number): Pt {
  const u = 1 - t;
  const u2 = u * u;
  const u3 = u2 * u;
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: u3 * c[0] + 3 * u2 * t * c[2] + 3 * u * t2 * c[4] + t3 * c[6],
    y: u3 * c[1] + 3 * u2 * t * c[3] + 3 * u * t2 * c[5] + t3 * c[7],
  };
}

function bezTan(c: Cubic, t: number): Pt {
  const u = 1 - t;
  const dx = 3 * u * u * (c[2] - c[0]) + 6 * u * t * (c[4] - c[2]) + 3 * t * t * (c[6] - c[4]);
  const dy = 3 * u * u * (c[3] - c[1]) + 6 * u * t * (c[5] - c[3]) + 3 * t * t * (c[7] - c[5]);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

function bezSub(c: Cubic, tMax: number): Cubic {
  const t = clamp(tMax, 0, 1);
  const p0 = [c[0], c[1]];
  const p1 = [c[2], c[3]];
  const p2 = [c[4], c[5]];
  const p3 = [c[6], c[7]];
  const q0 = [lerp(p0[0], p1[0], t), lerp(p0[1], p1[1], t)];
  const q1 = [lerp(p1[0], p2[0], t), lerp(p1[1], p2[1], t)];
  const q2 = [lerp(p2[0], p3[0], t), lerp(p2[1], p3[1], t)];
  const r0 = [lerp(q0[0], q1[0], t), lerp(q0[1], q1[1], t)];
  const r1 = [lerp(q1[0], q2[0], t), lerp(q1[1], q2[1], t)];
  const s0 = [lerp(r0[0], r1[0], t), lerp(r0[1], r1[1], t)];
  return [p0[0], p0[1], q0[0], q0[1], r0[0], r0[1], s0[0], s0[1]];
}

function taperedPath(c: Cubic, w0: number, w1: number, steps = 14, flare = 0): string {
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = bezPt(c, t);
    const tan = bezTan(c, t);
    const nx = -tan.y;
    const ny = tan.x;
    let hw = lerp(w0, w1, Math.pow(t, 0.8)) * 0.5;
    if (flare && t < 0.22) {
      hw += flare * Math.pow(1 - t / 0.22, 2.2);
    }
    left.push([p.x + nx * hw, p.y + ny * hw]);
    right.push([p.x - nx * hw, p.y - ny * hw]);
  }
  const baseP = bezPt(c, 0);
  const tip = bezPt(c, 1);
  const tTan = bezTan(c, 1);
  const rTip = Math.max(0.28, w1 * 0.52);
  let d = `M ${fmt(left[0][0])} ${fmt(left[0][1])}`;
  for (let j = 1; j < left.length; j++) d += ` L ${fmt(left[j][0])} ${fmt(left[j][1])}`;
  d += ` Q ${fmt(tip.x + tTan.x * rTip * 1.15)} ${fmt(tip.y + tTan.y * rTip * 1.15)} ${fmt(right[right.length - 1][0])} ${fmt(right[right.length - 1][1])}`;
  for (let k = right.length - 2; k >= 0; k--) d += ` L ${fmt(right[k][0])} ${fmt(right[k][1])}`;
  d += ` Q ${fmt(baseP.x)} ${fmt(baseP.y + 1.45)} ${fmt(left[0][0])} ${fmt(left[0][1])} Z`;
  return d;
}

function edgeShadePath(c: Cubic, w0: number, w1: number, side: number, ratio: number, steps = 10): string {
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = bezPt(c, t);
    const tan = bezTan(c, t);
    const nx = -tan.y * side;
    const ny = tan.x * side;
    const hw = lerp(w0, w1, Math.pow(t, 0.8)) * 0.5;
    outer.push([p.x + nx * hw, p.y + ny * hw]);
    inner.push([p.x + nx * hw * (1 - ratio), p.y + ny * hw * (1 - ratio)]);
  }
  let d = `M ${fmt(outer[0][0])} ${fmt(outer[0][1])}`;
  for (let j = 1; j < outer.length; j++) d += ` L ${fmt(outer[j][0])} ${fmt(outer[j][1])}`;
  for (let k = inner.length - 1; k >= 0; k--) d += ` L ${fmt(inner[k][0])} ${fmt(inner[k][1])}`;
  return `${d} Z`;
}

function makeArcCurve(start: Pt, dx: number, dy: number, archX: number, archY: number): Cubic {
  return [
    start.x,
    start.y,
    start.x + dx * 0.34 + archX,
    start.y + dy * 0.24 + archY,
    start.x + dx * 0.72 + archX * 0.28,
    start.y + dy * 0.74 - archY * 0.22,
    start.x + dx,
    start.y + dy,
  ];
}

function buildSkeleton(h: number, overflow: number, sx: number, sy: number) {
  const heightFactor = 0.29 + 0.71 * Math.pow(clamp(h, 0, 1), 0.88);
  const trunkNow = bezSub(TRUNK_FULL, heightFactor);
  const trunkBaseW = lerp(2.0, 7.2, Math.pow(clamp(h, 0, 1), 0.72));
  const trunkTipW = lerp(0.36, 0.58, h);
  const trunkFlare = smoothstep(0.24, 0.9, h) * 2.2;

  const branches: Record<string, BranchNode> = {};
  const branchList: BranchNode[] = [];

  const trunkObj: BranchNode = {
    id: "T",
    level: 0,
    flushOnly: false,
    fullCurve: TRUNK_FULL,
    nowCurve: trunkNow,
    localT: heightFactor,
    w0: trunkBaseW,
    w1: trunkTipW,
    flare: trunkFlare,
    grow: 1,
  };
  branches.T = trunkObj;
  branchList.push(trunkObj);

  const addBranch = (spec: BranchSpec) => {
    const parent = branches[spec.parent];
    if (!parent || parent.localT <= spec.attach + 0.005) return;
    let grow = smoothstep(spec.attach, spec.attach + spec.span, parent.localT);
    if (grow <= 0.02) return;
    if (spec.flushOnly) {
      grow *= smoothstep(0, 15, overflow);
      if (grow <= 0.02) return;
    }
    const anchor = bezPt(parent.fullCurve, spec.attach);
    const fullCurve = makeArcCurve(anchor, spec.dx * sx, spec.dy * sy, spec.ax * sx, spec.ay * sy);
    const curLen = 0.16 + 0.84 * grow;
    const node: BranchNode = {
      id: spec.id,
      level: spec.level,
      flushOnly: !!spec.flushOnly,
      fullCurve,
      nowCurve: bezSub(fullCurve, curLen),
      localT: curLen,
      w0: spec.w0 * (0.58 + 0.42 * grow),
      w1: spec.w1,
      flare: 0,
      grow,
    };
    branches[spec.id] = node;
    branchList.push(node);
  };

  PRIMARY_BRANCHES.forEach(addBranch);
  SECONDARY_BRANCHES.forEach(addBranch);
  FLUSH_BRANCHES.forEach(addBranch);

  // 动态顶芽新梢（h ∈ [0.26, 0.90) 之间柔缓抽高一节，避免中期树冠中央凹陷成 Y 形叉角）
  const leaderFade =
    h >= 0.26 && h < 0.9
      ? h > 0.76
        ? lerp(1.0, 0.0, smoothstep(0.76, 0.9, h))
        : smoothstep(0.26, 0.36, h)
      : 0;
  if (leaderFade > 0.08) {
    const lStart = trunkObj.localT - 0.015;
    const lEnd = Math.min(0.995, trunkObj.localT + lerp(0.08, 0.13, smoothstep(0.32, 0.58, h)) * leaderFade);
    if (lEnd > lStart + 0.02) {
      const sp0 = bezPt(TRUNK_FULL, lStart);
      const sp1 = bezPt(TRUNK_FULL, lerp(lStart, lEnd, 0.35));
      const sp2 = bezPt(TRUNK_FULL, lerp(lStart, lEnd, 0.72));
      const sp3 = bezPt(TRUNK_FULL, lEnd);
      const leaderCurve: Cubic = [sp0.x, sp0.y, sp1.x, sp1.y, sp2.x, sp2.y, sp3.x, sp3.y];
      const leadNode: BranchNode = {
        id: "LEAD",
        level: 2,
        flushOnly: true,
        fullCurve: leaderCurve,
        nowCurve: leaderCurve,
        localT: 1.0,
        w0: lerp(1.15, 1.55, h) * leaderFade,
        w1: 0.36,
        flare: 0,
        grow: leaderFade,
      };
      branches.LEAD = leadNode;
      branchList.push(leadNode);
    }
  }

  return { branches, branchList };
}

function generateLeaves(
  branches: Record<string, BranchNode>,
  h: number,
  leafFrac: number,
  overflow: number,
): LeafItem[] {
  const items: LeafItem[] = [];

  const pushLeaf = (
    key: string,
    branchId: string,
    u: number,
    angleDeg: number,
    petiole: number,
    len: number,
    widthRatio: number,
    curve: number,
    layer: 0 | 1 | 2 | 3,
    shadeKey: ShadeKey,
    order: number,
    vein: boolean,
  ) => {
    const b = branches[branchId];
    if (!b || u > b.localT + 0.002) return;
    if (order > leafFrac + 0.006 && !(overflow > 0 && order >= 1.0)) return;
    items.push({
      key,
      branchId,
      u: Math.min(u, b.localT - 0.002),
      angleDeg,
      petiole,
      len,
      widthRatio,
      curve,
      layer,
      shadeKey,
      order,
      vein,
      reveal: order >= 1.0 ? 1 : smoothstep(order - 0.03, order + 0.09, leafFrac),
    });
  };

  // 1) 主干嫩芽先驱叶（月初极低树高也舒展饱满；成树时柔和让位）
  const shrink = h > 0.36 ? lerp(1.0, 0.0, smoothstep(0.36, 0.58, h)) : 1.0;
  if (shrink > 0.08 && branches.T) {
    SPROUT_LEAVES.forEach(([u, ang, pet, len, wr, curve, layer, shadeKey, order], i) => {
      if (u > branches.T.localT + 0.002) return;
      items.push({
        key: `sp-${i}`,
        branchId: "T",
        u: Math.min(u, branches.T.localT - 0.002),
        angleDeg: ang,
        petiole: pet * shrink,
        len: len * shrink,
        widthRatio: wr,
        curve,
        layer,
        shadeKey,
        order,
        vein: true,
        reveal: smoothstep(order - 0.02, order + 0.06, leafFrac) * shrink,
      });
    });
  }

  // 2) 各枝条对生银圆/微卵叶簇
  SPRAYS.forEach((sp, si) => {
    if (!branches[sp.id]) return;
    for (let p = 0; p < sp.pairs; p++) {
      const frac = sp.pairs === 1 ? 0.65 : p / (sp.pairs - 1);
      const u = lerp(sp.u0, sp.u1, frac);
      const seedBase = (si + 1) * 31 + p * 7;

      const sides = [-1, 1];
      for (let k = 0; k < 2; k++) {
        const side = sides[k];
        const r1 = hash(seedBase + k * 13);
        const r2 = hash(seedBase + k * 29);
        const r3 = hash(seedBase + k * 41);
        const uLeaf = clamp(u + (k === 1 ? 0.032 : 0) + (r1 - 0.5) * 0.04, 0.14, 0.99);
        const ang = side * lerp(58, 30, frac) + (r2 - 0.5) * 18;
        const len = sp.len * lerp(0.92, 1.06, Math.sin(frac * Math.PI * 0.85)) * (0.9 + r3 * 0.22);
        const wr = sp.wr * (0.92 + r1 * 0.16);
        const pet = lerp(1.9, 1.3, frac);
        const curve = side * (0.04 + r2 * 0.07);
        const order = clamp(sp.o0 + frac * sp.oSpan * 0.72 + (k === 1 ? 0.08 : 0) + (r3 - 0.5) * 0.07, 0.08, 0.99);

        let layer: 0 | 1 | 2 | 3 = p % 2 === 0 && k === 0 ? 1 : frac > 0.55 || k === 1 ? 3 : 2;
        if (sp.sh === 0 && k === 0) layer = 0;

        let shadeKey: ShadeKey;
        if (layer === 0) shadeKey = 0;
        else if (layer === 1) shadeKey = r1 < 0.22 ? "olive" : r1 < 0.48 ? "silver" : 1;
        else if (layer === 2) shadeKey = r2 < 0.2 ? "silver" : 2;
        else shadeKey = r3 < 0.3 ? 2 : 3;

        pushLeaf(`${sp.id}-${p}-${k}`, sp.id, uLeaf, ang, pet, len, wr, curve, layer, shadeKey, order, layer >= 2 && len > 8.6);
      }

      if (sp.id !== "T" && p > 0 && p < sp.pairs - 1 && hash(seedBase + 99) > 0.28) {
        const bgOrder = clamp(sp.o0 + frac * sp.oSpan * 0.85 + 0.12, 0.18, 0.98);
        const bgSide = p % 2 === 0 ? -1 : 1;
        pushLeaf(
          `${sp.id}-${p}-bg`,
          sp.id,
          u,
          bgSide * 22,
          1.3,
          sp.len * 1.12,
          0.68,
          bgSide * 0.04,
          0,
          hash(seedBase + 77) > 0.5 ? 0 : 1,
          bgOrder,
          false,
        );
      }
    }

    const tipOrder = clamp(sp.o0 + sp.oSpan * 0.42, 0.12, 0.96);
    const tipShift = (hash(si * 17 + 3) - 0.5) * 14;
    pushLeaf(`${sp.id}-tip`, sp.id, 0.99, tipShift, 1.35, sp.len * 0.98, sp.wr * 0.92, tipShift * 0.005, 3, 3, tipOrder, true);
  });

  // 3) 动态顶芽新梢叶片
  const bLead = branches.LEAD;
  if (bLead && h >= 0.26 && h < 0.9) {
    const budScale = bLead.grow;
    const apexLeaves: readonly { u: number; ang: number; pet: number; len: number; wr: number; curve: number; layer: 1 | 2 | 3; sh: ShadeKey }[] = [
      { u: 0.28, ang: -50, pet: 1.5, len: 9.6, wr: 0.6, curve: -0.05, layer: 1, sh: 1 },
      { u: 0.38, ang: 48, pet: 1.5, len: 9.4, wr: 0.58, curve: 0.05, layer: 2, sh: 2 },
      { u: 0.62, ang: -40, pet: 1.4, len: 9.2, wr: 0.56, curve: -0.05, layer: 2, sh: 2 },
      { u: 0.72, ang: 38, pet: 1.4, len: 9.0, wr: 0.54, curve: 0.05, layer: 3, sh: 3 },
      { u: 0.97, ang: -4, pet: 1.3, len: 9.8, wr: 0.52, curve: -0.04, layer: 3, sh: 3 },
    ];
    apexLeaves.forEach((al, ai) => {
      items.push({
        key: `lead-${ai}`,
        branchId: "LEAD",
        u: al.u,
        angleDeg: al.ang,
        petiole: al.pet * lerp(0.7, 1.0, budScale),
        len: al.len * lerp(0.72, 1.0, budScale),
        widthRatio: al.wr,
        curve: al.curve,
        layer: al.layer,
        shadeKey: al.sh,
        order: 0.02,
        vein: true,
        reveal: budScale,
      });
    });
  }

  // 4) 超满叶丰盈嫩梢新叶（overflow > 0）
  if (overflow > 0) {
    FLUSH_LEAVES.forEach(([bid, u, ang, pet, len, wr, curve, layer, shadeKey, overflowAt], fi) => {
      if (overflow < overflowAt - 1) return;
      const bF = branches[bid];
      if (!bF || u > bF.localT + 0.002) return;
      items.push({
        key: `fl-${fi}`,
        branchId: bid,
        u: Math.min(u, bF.localT - 0.002),
        angleDeg: ang,
        petiole: pet,
        len,
        widthRatio: wr,
        curve,
        layer,
        shadeKey,
        order: 1.01,
        vein: true,
        reveal: smoothstep(overflowAt - 2, overflowAt + 3, overflow),
      });
    });
  }

  return items;
}

function computeLeafGeometry(
  item: LeafItem,
  anchor: Pt,
  angleRad: number,
  scale: number,
): RenderedLeaf {
  const s = clamp(scale, 0.18, 1.15);
  const pLen = item.petiole * s;
  const bLen = item.len * s;
  const bWid = bLen * item.widthRatio;
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const nx = -dy;
  const ny = dx;

  const bx = anchor.x + dx * pLen;
  const by = anchor.y + dy * pLen;
  const bow = bLen * item.curve;
  const tx = bx + dx * bLen + nx * bow;
  const ty = by + dy * bLen + ny * bow;
  const mx = bx + dx * (bLen * 0.44) + nx * (bow * 0.5);
  const my = by + dy * (bLen * 0.44) + ny * (bow * 0.5);
  const hw = bWid * 0.5;

  const c1x = bx + dx * (bLen * 0.14) + nx * (hw * 1.16 + bow * 0.1);
  const c1y = by + dy * (bLen * 0.14) + ny * (hw * 1.16 + bow * 0.1);
  const c2x = bx + dx * (bLen * 0.62) + nx * (hw * 1.0 + bow * 0.58);
  const c2y = by + dy * (bLen * 0.62) + ny * (hw * 1.0 + bow * 0.58);
  const c3x = bx + dx * (bLen * 0.62) - nx * (hw * 0.98 - bow * 0.58);
  const c3y = by + dy * (bLen * 0.62) - ny * (hw * 0.98 - bow * 0.58);
  const c4x = bx + dx * (bLen * 0.14) - nx * (hw * 1.12 - bow * 0.1);
  const c4y = by + dy * (bLen * 0.14) - ny * (hw * 1.12 - bow * 0.1);

  const bladeD =
    `M ${fmt(bx)} ${fmt(by)}` +
    ` C ${fmt(c1x)} ${fmt(c1y)}, ${fmt(c2x)} ${fmt(c2y)}, ${fmt(tx)} ${fmt(ty)}` +
    ` C ${fmt(c3x)} ${fmt(c3y)}, ${fmt(c4x)} ${fmt(c4y)}, ${fmt(bx)} ${fmt(by)} Z`;

  let veinD: string | null = null;
  let subVeinD: string | null = null;
  if (item.vein && bLen > 5.0) {
    const tipX = bx + dx * (bLen * 0.8) + nx * (bow * 0.72);
    const tipY = by + dy * (bLen * 0.8) + ny * (bow * 0.72);
    veinD = `M ${fmt(bx)} ${fmt(by)} Q ${fmt(mx)} ${fmt(my)} ${fmt(tipX)} ${fmt(tipY)}`;
    if (bLen > 7.4) {
      const v1x = bx + dx * (bLen * 0.34) + nx * (bow * 0.28);
      const v1y = by + dy * (bLen * 0.34) + ny * (bow * 0.28);
      const v2x = bx + dx * (bLen * 0.56) + nx * (bow * 0.52);
      const v2y = by + dy * (bLen * 0.56) + ny * (bow * 0.52);
      subVeinD =
        `M ${fmt(v1x)} ${fmt(v1y)} L ${fmt(v1x + dx * bLen * 0.14 + nx * hw * 0.52)} ${fmt(v1y + dy * bLen * 0.14 + ny * hw * 0.52)}` +
        ` M ${fmt(v1x)} ${fmt(v1y)} L ${fmt(v1x + dx * bLen * 0.14 - nx * hw * 0.5)} ${fmt(v1y + dy * bLen * 0.14 - ny * hw * 0.5)}` +
        ` M ${fmt(v2x)} ${fmt(v2y)} L ${fmt(v2x + dx * bLen * 0.12 + nx * hw * 0.42)} ${fmt(v2y + dy * bLen * 0.12 + ny * hw * 0.42)}` +
        ` M ${fmt(v2x)} ${fmt(v2y)} L ${fmt(v2x + dx * bLen * 0.12 - nx * hw * 0.4)} ${fmt(v2y + dy * bLen * 0.12 - ny * hw * 0.4)}`;
    }
  }

  return {
    key: item.key,
    ax: anchor.x,
    ay: anchor.y,
    petEndX: bx + dx * 0.6,
    petEndY: by + dy * 0.6,
    bladeD,
    veinD,
    subVeinD,
    shadeKey: item.shadeKey,
    layer: item.layer,
    tip: { x: tx, y: ty },
  };
}

function buildBarkGrain(trunk: BranchNode): { d: string; hi: boolean }[] {
  const c = trunk.nowCurve;
  const offsets = [-0.26, 0.05, 0.28];
  const ranges: readonly [number, number][] = [
    [0.06, 0.42],
    [0.15, 0.62],
    [0.09, 0.36],
  ];
  return offsets.map((off, i) => {
    let d = "";
    for (let s = 0; s <= 7; s++) {
      const t = lerp(ranges[i][0], ranges[i][1], s / 7);
      const p = bezPt(c, t);
      const tan = bezTan(c, t);
      const nx = -tan.y;
      const ny = tan.x;
      const hw = lerp(trunk.w0, trunk.w1, Math.pow(t, 0.8)) * 0.5;
      d += `${s === 0 ? "M " : " L "}${fmt(p.x + nx * hw * off)} ${fmt(p.y + ny * hw * off)}`;
    }
    return { d, hi: i === 1 };
  });
}

export default function EucalyptusTree({
  growth,
  doneCount,
  width = 160,
  height = 120,
  fullI = TREE_CONFIG.fullI,
  ambientSlot = "morning",
  showAmbient = false,
  pulseKey = 0,
  ambientPulseKey = 0,
  species,
  ariaLabel,
  className,
}: EucalyptusTreeProps) {
  const spec = resolveSpecies(species);
  const rawUid = useId();
  const uid = `eb-${rawUid.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const reducedMotion = useReducedMotion();
  const ambientScene: TreeAmbientScene = ambientSceneOfSlot(ambientSlot);

  // 树体弹簧摇曳（仅在挂载后 pulseKey 实际递增时触发，避免初始挂载或撤销回放正向动效）
  const swayControls = useAnimationControls();
  const prevPulseKeyRef = useRef(pulseKey);
  useLayoutEffect(() => {
    if (pulseKey !== prevPulseKeyRef.current) {
      prevPulseKeyRef.current = pulseKey;
      if (pulseKey > 0 && !reducedMotion) {
        void swayControls.start({
          rotate: [0, 2.5, -1.7, 0.75, 0],
          transition: { duration: 0.54, ease: [0.22, 1, 0.36, 1] },
        });
      }
    }
  }, [pulseKey, reducedMotion, swayControls]);

  // 氛围天体（晨日 / 暖日 / 弯月）在已点亮态下再次完成事务/习惯时轻柔呼吸脉冲
  const emblemControls = useAnimationControls();
  const prevAmbientPulseRef = useRef(ambientPulseKey);
  const prevShowAmbientRef = useRef(showAmbient);
  useLayoutEffect(() => {
    const wasShowing = prevShowAmbientRef.current;
    const pulseChanged = ambientPulseKey !== prevAmbientPulseRef.current;
    prevShowAmbientRef.current = showAmbient;
    prevAmbientPulseRef.current = ambientPulseKey;

    if (showAmbient && wasShowing && pulseChanged && ambientPulseKey > 0 && !reducedMotion) {
      void emblemControls.start({
        scale: [1, 1.13, 1],
        transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1] },
      });
    }
  }, [showAmbient, ambientPulseKey, reducedMotion, emblemControls]);

  const scene = useMemo(() => {
    const hVal = clamp(growth.height, 0, 1);
    const done = Math.max(0, doneCount);
    const leafFrac = clamp(done / Math.max(1, fullI), 0, 1);
    const overflow = Math.max(0, done - fullI);
    const sx = spec.canopyScaleX ?? 1;
    const sy = spec.canopyScaleY ?? 1;

    // 当月尚未完成任何事务时保留一截安静萌芽茎 + 2 枚极小芽叶，零惩罚不空白
    const isDormant = done <= 0;
    const effectiveH = isDormant ? 0.04 : Math.max(0.04, hVal);
    const { branches, branchList } = buildSkeleton(effectiveH, overflow, sx, sy);

    const layerBuckets: [RenderedLeaf[], RenderedLeaf[], RenderedLeaf[], RenderedLeaf[]] = [
      [],
      [],
      [],
      [],
    ];
    const dewCandidates: Pt[] = [];

    if (isDormant && branches.T) {
      const tTop = branches.T.localT;
      const anchor = bezPt(TRUNK_FULL, tTop - 0.01);
      const tan = bezTan(TRUNK_FULL, tTop - 0.01);
      const baseAng = Math.atan2(tan.y, tan.x);
      const budLeft = computeLeafGeometry(
        { key: "dorm-l", branchId: "T", u: tTop, angleDeg: -42, petiole: 1.1, len: 5.2, widthRatio: 0.68, curve: -0.05, layer: 2, shadeKey: 2, order: 0, vein: false, reveal: 1 },
        anchor,
        baseAng - (42 * Math.PI) / 180,
        0.92,
      );
      const budRight = computeLeafGeometry(
        { key: "dorm-r", branchId: "T", u: tTop, angleDeg: 40, petiole: 1.1, len: 5.0, widthRatio: 0.66, curve: 0.05, layer: 3, shadeKey: 3, order: 0, vein: false, reveal: 1 },
        anchor,
        baseAng + (40 * Math.PI) / 180,
        0.92,
      );
      layerBuckets[2].push(budLeft);
      layerBuckets[3].push(budRight);
    } else {
      const leafItems = generateLeaves(branches, effectiveH, leafFrac, overflow);
      for (const lf of leafItems) {
        const br = branches[lf.branchId];
        if (!br) continue;
        const anchor = bezPt(br.fullCurve, lf.u);
        const tan = bezTan(br.fullCurve, lf.u);
        const ang = Math.atan2(tan.y, tan.x) + (lf.angleDeg * Math.PI) / 180;
        const ageScale =
          lerp(0.84, 1.0, smoothstep(0.08, 0.6, effectiveH)) * lerp(0.46, 1.0, lf.reveal);
        const rendered = computeLeafGeometry(lf, anchor, ang, ageScale);
        layerBuckets[lf.layer].push(rendered);
        if (
          lf.layer >= 2 &&
          lf.u > 0.5 &&
          (lf.branchId === "L1" || lf.branchId === "R1" || lf.branchId === "L2" || lf.branchId === "T")
        ) {
          dewCandidates.push(rendered.tip);
        }
      }
    }

    // 自然根爪
    const rootG = smoothstep(0.18, 0.88, effectiveH);
    const roots =
      rootG > 0.02
        ? (() => {
            const l1 = lerp(3.5, 13.5, rootG);
            const r1 = lerp(3.0, 12.2, rootG);
            const m1 = lerp(1.5, 5.2, rootG);
            const w = lerp(1.1, 2.7, rootG);
            return [
              {
                key: "rt-l",
                d: taperedPath([BASE_X - 1.6, 108.5, BASE_X - 2.6, 112.8, BASE_X - l1 * 0.55, 114.8, BASE_X - l1, 115.6], w, 0.35, 10, 0),
                fill: spec.bark,
                opacity: 1,
              },
              {
                key: "rt-r",
                d: taperedPath([BASE_X + 1.6, 108.8, BASE_X + 2.8, 112.9, BASE_X + r1 * 0.52, 114.9, BASE_X + r1, 115.6], w * 0.9, 0.32, 10, 0),
                fill: spec.barkDark,
                opacity: 0.8,
              },
              {
                key: "rt-m",
                d: taperedPath([BASE_X + 0.1, 109.8, BASE_X + 0.6, 113.0, BASE_X + m1 * 0.55, 115.0, BASE_X + m1, 116.1], w * 0.62, 0.28, 8, 0),
                fill: spec.bark,
                opacity: 0.88,
              },
            ];
          })()
        : [];

    // 树干与各级分枝（含受光/背光边带与树皮纹）
    const wood = branchList.map((br) => ({
      key: br.id,
      flushOnly: br.flushOnly,
      bodyD: taperedPath(br.nowCurve, br.w0, br.w1, br.level === 0 ? 18 : 11, br.flare),
      shadeD: br.flushOnly
        ? null
        : edgeShadePath(br.nowCurve, br.w0, br.w1, 1, br.level === 0 ? 0.32 : 0.26, br.level === 0 ? 12 : 8),
      shadeO: br.level === 0 ? 0.38 : 0.28,
      hiD: br.flushOnly
        ? null
        : edgeShadePath(br.nowCurve, br.w0, br.w1, -1, 0.16, br.level === 0 ? 12 : 8),
      hiO: br.level === 0 ? 0.3 : 0.2,
      grain: br.level === 0 ? buildBarkGrain(br) : [],
    }));

    // 尤加利伞状萼托 + 辐射状蜡金细蕊花苞（height >= 0.65）
    const buds: RenderedBud[] = [];
    if (!isDormant && effectiveH >= 0.65) {
      BLOOM_CLUSTERS.forEach((cl, ci) => {
        if (effectiveH < cl.thresh) return;
        const brB = branches[cl.branch];
        if (!brB || cl.u > brB.localT - 0.02) return;
        const bScale = smoothstep(cl.thresh, cl.thresh + 0.14, effectiveH);
        const bAnchor = bezPt(brB.fullCurve, cl.u);
        const bTan = bezTan(brB.fullCurve, cl.u);
        const bAng = Math.atan2(bTan.y, bTan.x) + cl.side * 0.9;
        for (let k = 0; k < cl.count; k++) {
          const subAng = bAng + (k - (cl.count - 1) * 0.5) * 0.56;
          const stalkLen = (3.8 + (k % 2) * 0.8) * bScale;
          const ux = Math.cos(subAng);
          const uy = Math.sin(subAng);
          const bx2 = bAnchor.x + ux * stalkLen;
          const by2 = bAnchor.y + uy * stalkLen;
          const rCap = (1.55 + (k === 1 ? 0.2 : 0)) * bScale;
          const stamens: RenderedStamen[] = [];
          for (let st = -2; st <= 2; st++) {
            const sa = subAng + st * 0.34;
            const sl = rCap * (1.28 - Math.abs(st) * 0.1);
            stamens.push({
              key: `st-${st}`,
              x1: bx2,
              y1: by2,
              x2: bx2 + Math.cos(sa) * sl,
              y2: by2 + Math.sin(sa) * sl,
              hi: st === 0,
            });
          }
          buds.push({
            key: `bud-${ci}-${k}`,
            ax: bAnchor.x,
            ay: bAnchor.y,
            bx: bx2,
            by: by2,
            calyxX: bx2 - ux * rCap * 0.35,
            calyxY: by2 - uy * rCap * 0.35,
            calyxRx: rCap * 0.82,
            calyxRy: rCap * 0.62,
            rCap,
            stamens,
          });
        }
      });
    }

    // 超满叶落果 / 落叶（最多 5 件）
    const fallen =
      overflow > 0
        ? FALLEN_ITEMS.filter((it) => overflow >= it.overflowAt).map((it, idx) => ({
            ...it,
            key: `fal-${idx}`,
            opacity: smoothstep(it.overflowAt - 1, it.overflowAt + 3, overflow) * (it.type === "cap" ? 0.88 : 0.74),
          }))
        : [];

    // 栖息在上层叶尖的晨露（最多 3 颗，间距 > 26px）
    const dewPts: Pt[] = [];
    if (dewCandidates.length > 0) {
      dewCandidates.sort((a, b) => a.y - b.y);
      dewPts.push(dewCandidates[0]);
      for (let i = 1; i < dewCandidates.length && dewPts.length < 3; i++) {
        const cand = dewCandidates[i];
        if (dewPts.every((p) => Math.hypot(p.x - cand.x, p.y - cand.y) > 26)) {
          dewPts.push(cand);
        }
      }
    }

    const shadowRx = lerp(11, 35, smoothstep(0.08, 0.96, effectiveH));
    const shadowRy = lerp(2.1, 3.9, smoothstep(0.08, 0.96, effectiveH));

    return { layerBuckets, roots, wood, buds, fallen, dewPts, shadowRx, shadowRy };
  }, [growth.height, doneCount, fullI, spec.bark, spec.barkDark, spec.canopyScaleX, spec.canopyScaleY]);

  const renderLeaves = (list: RenderedLeaf[]) =>
    list.map((lf) => {
      const tone = spec.leaves[lf.shadeKey];
      return (
        <g key={lf.key}>
          <line
            x1={fmt(lf.ax)}
            y1={fmt(lf.ay)}
            x2={fmt(lf.petEndX)}
            y2={fmt(lf.petEndY)}
            stroke={spec.petiole}
            strokeWidth="0.6"
            strokeLinecap="round"
          />
          <path
            d={lf.bladeD}
            fill={`url(#${uid}-lg-${lf.shadeKey})`}
            stroke={tone.edge}
            strokeWidth="0.38"
            strokeLinejoin="round"
          />
          {lf.veinD && (
            <path
              d={lf.veinD}
              fill="none"
              stroke={tone.vein}
              strokeWidth="0.4"
              strokeLinecap="round"
            />
          )}
          {lf.subVeinD && (
            <path
              d={lf.subVeinD}
              fill="none"
              stroke={tone.vein}
              strokeWidth="0.28"
              strokeLinecap="round"
              opacity="0.72"
            />
          )}
        </g>
      );
    });

  return (
    <svg
      className={className ? `euca-tree ${className}` : "euca-tree"}
      viewBox="0 0 176 132"
      width={width}
      height={height}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label={ariaLabel ?? "本月尤加利树"}
      style={{ display: "block", overflow: "visible" }}
    >
      <defs>
        <linearGradient id={`${uid}-datum`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--tree-datum)" stopOpacity="0" />
          <stop offset="22%" stopColor="var(--tree-datum)" stopOpacity="1" />
          <stop offset="78%" stopColor="var(--tree-datum)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--tree-datum)" stopOpacity="0" />
        </linearGradient>
        <radialGradient id={`${uid}-sh`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--tree-shadow)" stopOpacity="1" />
          <stop offset="68%" stopColor="var(--tree-shadow)" stopOpacity="0.3" />
          <stop offset="100%" stopColor="var(--tree-shadow)" stopOpacity="0" />
        </radialGradient>
        {SHADE_KEYS.map((sk) => (
          <linearGradient key={sk} id={`${uid}-lg-${sk}`} x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={spec.leaves[sk].lo} />
            <stop offset="100%" stopColor={spec.leaves[sk].hi} />
          </linearGradient>
        ))}
        <radialGradient id={`${uid}-smh`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--tree-dawn-halo)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--tree-dawn-halo)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${uid}-snh`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--tree-noon-halo)" stopOpacity="1" />
          <stop offset="100%" stopColor="var(--tree-noon-halo)" stopOpacity="0" />
        </radialGradient>
        <mask id={`${uid}-moon-mask`}>
          <rect x="132" y="14" width="24" height="24" fill="white" />
          <circle cx="146.9" cy="23.9" r="4.8" fill="black" />
        </mask>
      </defs>

      {/* 后置氛围层：晨日 / 午日薄雾云 / 弯月（无大光晕 / 无靶心环 / 无光束） */}
      <g data-layer="ambient-back" className="euca-ambient-back">
        <AnimatePresence initial={false}>
          {showAmbient && ambientScene === "morning" && (
            <motion.g
              key="back-morning"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.g
                animate={emblemControls}
                style={{ transformOrigin: "30px 34px", transformBox: "view-box" }}
              >
                <circle cx="30" cy="34" r="9.6" fill={`url(#${uid}-smh)`} />
                <circle cx="30" cy="34" r="4.3" fill="var(--tree-dawn)" opacity="0.88" />
              </motion.g>
            </motion.g>
          )}

          {showAmbient && ambientScene === "noon" && (
            <motion.g
              key="back-noon"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.g
                animate={emblemControls}
                style={{ transformOrigin: "145px 25px", transformBox: "view-box" }}
              >
                <circle cx="145" cy="25" r="8.8" fill={`url(#${uid}-snh)`} />
                <circle cx="145" cy="25" r="3.9" fill="var(--tree-noon)" opacity="0.88" />
              </motion.g>
              <motion.g
                animate={reducedMotion ? { x: 0 } : { x: [-3.5, 3.5, -3.5] }}
                transition={
                  reducedMotion
                    ? undefined
                    : { duration: 7.2, repeat: Infinity, ease: "easeInOut" }
                }
              >
                <path
                  d="M 112 34.5 Q 124 31.8 134 34.5 Q 140 33.2 146 35.0 Q 134 36.4 112 34.5 Z"
                  fill="var(--tree-cloud)"
                />
                <path
                  d="M 18 28.5 Q 28 26.5 38 28.5 Q 28 29.8 18 28.5 Z"
                  fill="var(--tree-cloud)"
                  opacity="0.72"
                />
              </motion.g>
            </motion.g>
          )}

          {showAmbient && ambientScene === "evening" && (
            <motion.g
              key="back-evening"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
            >
              <motion.g
                animate={emblemControls}
                style={{ transformOrigin: "144.2px 25.8px", transformBox: "view-box" }}
              >
                <circle
                  cx="144.2"
                  cy="25.8"
                  r="5.3"
                  fill="var(--tree-eve)"
                  mask={`url(#${uid}-moon-mask)`}
                  style={{ opacity: "var(--tree-eve-opacity)" }}
                />
              </motion.g>
            </motion.g>
          )}
        </AnimatePresence>
      </g>

      {/* 地平细线、柔椭圆接触影与超满叶落果/落叶（固定在地面，不随树体摇曳） */}
      <g data-layer="ground">
        <line x1="26" y1="115.6" x2="150" y2="115.6" stroke={`url(#${uid}-datum)`} strokeWidth="0.55" />
        <ellipse
          cx={fmt(BASE_X + 0.5)}
          cy="116.0"
          rx={fmt(scene.shadowRx)}
          ry={fmt(scene.shadowRy)}
          fill={`url(#${uid}-sh)`}
        />
        {scene.fallen.map((it) => (
          <g
            key={it.key}
            opacity={fmt(it.opacity)}
            transform={`translate(${it.x} ${it.y}) rotate(${it.rot})`}
          >
            {it.type === "cap" ? (
              <>
                <ellipse rx={it.r} ry={fmt(it.r * 0.72)} fill={spec.fallenHi} />
                <ellipse
                  cx="-0.4"
                  cy="-0.3"
                  rx={fmt(it.r * 0.34)}
                  ry={fmt(it.r * 0.22)}
                  fill={spec.bloomHi}
                  opacity="0.72"
                />
              </>
            ) : (
              <path
                d={`M ${fmt(-it.r)} 0 Q 0 ${fmt(-it.r * 0.62)} ${fmt(it.r)} 0 Q 0 ${fmt(it.r * 0.5)} ${fmt(-it.r)} 0 Z`}
                fill={spec.leaves[1].hi}
              />
            )}
          </g>
        ))}
      </g>

      {/* 树体组：完成任意事务或习惯时绕根部 (87, 114.6) 轻量弹簧摇曳 */}
      <motion.g
        animate={swayControls}
        style={{ transformOrigin: `${BASE_X}px ${BASE_Y}px`, transformBox: "view-box" }}
      >
        <g data-layer="leaves-back-0">{renderLeaves(scene.layerBuckets[0])}</g>
        <g data-layer="leaves-back-1">{renderLeaves(scene.layerBuckets[1])}</g>

        <g data-layer="trunk" className="euca-trunk">
          {scene.roots.map((rt) => (
            <path key={rt.key} d={rt.d} fill={rt.fill} opacity={rt.opacity} />
          ))}
          {scene.wood.map((w) => (
            <g key={w.key}>
              <path d={w.bodyD} fill={w.flushOnly ? spec.petiole : spec.bark} />
              {w.shadeD && <path d={w.shadeD} fill={spec.barkDark} opacity={w.shadeO} />}
              {w.hiD && <path d={w.hiD} fill={spec.barkLight} opacity={w.hiO} />}
              {w.grain.map((g, gi) => (
                <path
                  key={gi}
                  d={g.d}
                  fill="none"
                  stroke={g.hi ? spec.barkHiStroke : spec.barkGrain}
                  strokeWidth="0.44"
                  strokeLinecap="round"
                />
              ))}
            </g>
          ))}
        </g>

        <g data-layer="leaves-front-2">{renderLeaves(scene.layerBuckets[2])}</g>

        <g data-layer="bloom" className="euca-bloom">
          {scene.buds.map((b) => (
            <g key={b.key}>
              <line
                x1={fmt(b.ax)}
                y1={fmt(b.ay)}
                x2={fmt(b.bx)}
                y2={fmt(b.by)}
                stroke={spec.petiole}
                strokeWidth="0.48"
                strokeLinecap="round"
              />
              <ellipse
                cx={fmt(b.calyxX)}
                cy={fmt(b.calyxY)}
                rx={fmt(b.calyxRx)}
                ry={fmt(b.calyxRy)}
                fill={spec.calyx}
              />
              {b.stamens.map((st) => (
                <line
                  key={st.key}
                  x1={fmt(st.x1)}
                  y1={fmt(st.y1)}
                  x2={fmt(st.x2)}
                  y2={fmt(st.y2)}
                  stroke={st.hi ? spec.bloomHi : spec.bloom}
                  strokeWidth="0.46"
                  strokeLinecap="round"
                />
              ))}
              <circle cx={fmt(b.bx)} cy={fmt(b.by)} r={fmt(b.rCap * 0.62)} fill={spec.bloom} />
              <circle
                cx={fmt(b.bx - b.rCap * 0.18)}
                cy={fmt(b.by - b.rCap * 0.18)}
                r={fmt(b.rCap * 0.24)}
                fill={spec.bloomHi}
                opacity="0.92"
              />
            </g>
          ))}
        </g>

        <g data-layer="leaves-front-3">{renderLeaves(scene.layerBuckets[3])}</g>

        {/* 前置叶尖晨露（随树体轻摇，始终贴合叶尖） */}
        <g data-layer="ambient-dew" className="euca-ambient-dew">
          <AnimatePresence initial={false}>
            {showAmbient && ambientScene === "morning" && (
              <motion.g
                key="dew-layer"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}
              >
                {scene.dewPts.map((dp, idx) => (
                  <motion.g
                    key={`dew-${idx}`}
                    animate={
                      reducedMotion
                        ? { opacity: 0.92 }
                        : { opacity: [0.62, 1, 0.62] }
                    }
                    transition={
                      reducedMotion
                        ? undefined
                        : {
                            duration: 3.1 + idx * 0.45,
                            delay: idx * 0.8,
                            repeat: Infinity,
                            ease: "easeInOut",
                          }
                    }
                  >
                    <circle cx={fmt(dp.x)} cy={fmt(dp.y + 0.4)} r="1.32" fill="var(--tree-dew)" opacity="0.86" />
                    <circle cx={fmt(dp.x - 0.36)} cy={fmt(dp.y - 0.04)} r="0.45" fill="var(--tree-dew-hi)" opacity="0.94" />
                  </motion.g>
                ))}
              </motion.g>
            )}
          </AnimatePresence>
        </g>
      </motion.g>

      {/* 前置晚间 / 休息暖金萤火 */}
      <g data-layer="ambient" className="euca-ambient">
        <AnimatePresence initial={false}>
          {showAmbient && ambientScene === "evening" && (
            <motion.g
              key="front-evening"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            >
              {FIREFLIES.map((ff, idx) => (
                <motion.g
                  key={`ff-${idx}`}
                  animate={
                    reducedMotion
                      ? { x: 0, y: 0, opacity: 1 }
                      : {
                          x: [0, 1.8, -1.2, 0],
                          y: [0, -2.6, -3.4, 0],
                          opacity: [0.55, 1, 0.68, 0.55],
                        }
                  }
                  transition={
                    reducedMotion
                      ? undefined
                      : {
                          duration: ff.dur,
                          delay: ff.delay,
                          repeat: Infinity,
                          ease: "easeInOut",
                        }
                  }
                >
                  <circle
                    cx={ff.x}
                    cy={ff.y}
                    r={fmt(ff.r * 2.4)}
                    fill="var(--tree-firefly)"
                    style={{ opacity: `calc(var(--tree-firefly-halo-o) * ${ff.haloScale})` }}
                  />
                  <circle
                    cx={ff.x}
                    cy={ff.y}
                    r={ff.r}
                    fill="var(--tree-firefly)"
                    style={{ opacity: `calc(var(--tree-firefly-o) * ${ff.oScale})` }}
                  />
                </motion.g>
              ))}
            </motion.g>
          )}
        </AnimatePresence>
      </g>
    </svg>
  );
}
