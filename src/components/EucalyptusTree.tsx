// 1.5.0：精修样式 A · 尤加利枝叶（Botanical Eucalyptus）纯剪影 SVG 组件。
// 语义分层：ambient / trunk / branches / leaves / bloom，便于后续直接替换美术路径而不动业务层。
// 几何约定：
//   - viewBox="0 0 160 120"，地平锚点 (80, 104)，无硬直线地平线，用柔椭圆根影承托；
//   - 所有叶片均带短叶柄与极细叶脉，严格挂载在当前已长出的茎顶或分枝节点上，绝不浮空；
//   - doneCount > fullI 时进入「丰盈叠生」：持续抽出外围细嫩副枝，并在根影旁落下最多 5 颗金果；
//   - 全部颜色走 src/styles/index.css 主题 CSS 变量，深浅两套主题均清晰耐看。
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { TREE_CONFIG, type TreeGrowth } from "../services/treeService";

export interface EucalyptusTreeProps {
  growth: TreeGrowth;
  /** 当月有效完成件数（用于驱动超过 fullI 后的丰盈叠生层）。 */
  doneCount: number;
  width?: number;
  height?: number;
  /** 可调满叶件数基准，默认取 TREE_CONFIG.fullI（100）。 */
  fullI?: number;
  /** 是否点亮右上角极简暖日氛围层（仅当月且今日完成至少 1 次习惯时传 true；往月林子不传）。 */
  showAmbientSun?: boolean;
  /** 一次性任务完成触发键（递增时触发约 460ms 轻微弹性摇曳，满叶后仍反馈）。 */
  pulseKey?: number;
  /** 习惯打卡触发键（递增时：暖日首次出现淡入 300ms，已点亮时轻脉冲）。 */
  ambientPulseKey?: number;
  ariaLabel?: string;
  className?: string;
}

type Pt = readonly [number, number];

interface Curve {
  pts: Pt[];
}

interface BranchSpec {
  id: number;
  /** 挂载在主干中心线的归一化位置 u（0 根部 → 1 茎顶） */
  u: number;
  /** 达到该树高比例后开始抽长 */
  startH: number;
  /** 相对主干锚点的终向偏移 */
  dx: number;
  dy: number;
  /** 控制点微弯系数（决定优雅的拱起弧度） */
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  /** 起始半宽相对主干基准半宽的比例 */
  widthRatio: number;
}

interface ComputedBranch {
  spec: BranchSpec;
  curve: Curve;
  progress: number;
  baseHW: number;
}

interface LeafSlot {
  host: "stem" | number;
  u: number;
  /** 相对宿主切线方向的侧向偏角（度），正/负决定左右舒展 */
  sideAngle: number;
  /** 短叶柄长度 */
  petiole: number;
  /** 叶片尺寸（rx 宽半径, ry 长半径） */
  rx: number;
  ry: number;
  /** 三阶尤加利灰绿分层：0 深背叶 / 1 主灰绿 / 2 前银绿 */
  tone: 0 | 1 | 2;
  /** 是否在枝条极早期也可挂载在茎顶/主干（保证 Day 1 嫩芽清晰） */
  alwaysStem?: boolean;
}

interface RenderedLeaf {
  key: string;
  ax: number;
  ay: number;
  cx: number;
  cy: number;
  bx: number;
  by: number;
  tipX: number;
  tipY: number;
  rx: number;
  ry: number;
  deg: number;
  tone: 0 | 1 | 2;
  isTender?: boolean;
}

interface BloomCluster {
  key: string;
  x: number;
  y: number;
  berries: { dx: number; dy: number; r: number }[];
}

interface SecondaryTwig {
  key: string;
  d: string;
  leaves: RenderedLeaf[];
}

const CX = 80;
const GROUND_Y = 104;

// 右上角极简暖日剪影（实心圆盘 + 8 条短放射线，无模糊光晕；位于缩放组外避免随树冠摇曳）
const SUN_CX = 136;
const SUN_CY = 22;
const SUN_DISC_R = 6.2;
const SUN_RAY_IN = 8.4;
const SUN_RAY_OUT = 11.6;
const SUN_RAYS = Array.from({ length: 8 }, (_, i) => {
  const rad = (i * Math.PI) / 4;
  return {
    x1: Math.cos(rad) * SUN_RAY_IN,
    y1: Math.sin(rad) * SUN_RAY_IN,
    x2: Math.cos(rad) * SUN_RAY_OUT,
    y2: Math.sin(rad) * SUN_RAY_OUT,
  };
});

// 8 根不对称有机尤加利主枝（恢复首版修长匀称比例，由外层整体等比例放大）
const BRANCH_SPECS: readonly BranchSpec[] = [
  { id: 0, u: 0.34, startH: 0.20, dx: -27, dy: -15, c1x: 0.38, c1y: -0.05, c2x: 0.78, c2y: 0.42, widthRatio: 0.46 },
  { id: 1, u: 0.41, startH: 0.24, dx: 26, dy: -17, c1x: 0.35, c1y: -0.08, c2x: 0.76, c2y: 0.46, widthRatio: 0.44 },
  { id: 2, u: 0.52, startH: 0.34, dx: -32, dy: -22, c1x: 0.32, c1y: 0.04, c2x: 0.74, c2y: 0.52, widthRatio: 0.40 },
  { id: 3, u: 0.58, startH: 0.38, dx: 30, dy: -24, c1x: 0.30, c1y: 0.02, c2x: 0.72, c2y: 0.56, widthRatio: 0.38 },
  { id: 4, u: 0.70, startH: 0.48, dx: -22, dy: -22, c1x: 0.28, c1y: 0.14, c2x: 0.70, c2y: 0.62, widthRatio: 0.34 },
  { id: 5, u: 0.75, startH: 0.52, dx: 21, dy: -21, c1x: 0.28, c1y: 0.16, c2x: 0.68, c2y: 0.64, widthRatio: 0.32 },
  { id: 6, u: 0.85, startH: 0.60, dx: -13, dy: -15, c1x: 0.26, c1y: 0.26, c2x: 0.68, c2y: 0.72, widthRatio: 0.26 },
  { id: 7, u: 0.88, startH: 0.62, dx: 12, dy: -14, c1x: 0.26, c1y: 0.28, c2x: 0.68, c2y: 0.74, widthRatio: 0.25 },
];

// 花果簇挂载点（绑定在活跃主枝的分叉/末梢，bloom > 0 起按序显现）
const BLOOM_ANCHORS: readonly { branchId: number; u: number; berries: { dx: number; dy: number; r: number }[] }[] = [
  { branchId: 2, u: 0.72, berries: [{ dx: -2.4, dy: -2.2, r: 2.0 }, { dx: 1.6, dy: -1.4, r: 1.7 }, { dx: -0.2, dy: 1.5, r: 1.5 }] },
  { branchId: 3, u: 0.68, berries: [{ dx: 2.3, dy: -2.0, r: 2.0 }, { dx: -1.5, dy: -1.5, r: 1.6 }] },
  { branchId: 4, u: 0.84, berries: [{ dx: -2.1, dy: -2.4, r: 1.9 }, { dx: 1.4, dy: -1.8, r: 1.6 }, { dx: 0.2, dy: 1.3, r: 1.4 }] },
  { branchId: 5, u: 0.82, berries: [{ dx: 2.0, dy: -2.3, r: 1.9 }, { dx: -1.2, dy: -1.2, r: 1.5 }] },
  { branchId: 6, u: 0.88, berries: [{ dx: -1.6, dy: -2.0, r: 1.8 }, { dx: 1.5, dy: -1.4, r: 1.5 }] },
  { branchId: 7, u: 0.90, berries: [{ dx: 1.7, dy: -2.2, r: 1.8 }, { dx: -1.3, dy: -1.1, r: 1.6 }, { dx: 0.5, dy: 1.4, r: 1.4 }] },
];

// 超过满叶件数后，落在软根影周围的最多 5 颗极简金果
const FALLEN_BERRIES: readonly { x: number; y: number; r: number }[] = [
  { x: 67.5, y: 105.6, r: 1.9 },
  { x: 92.8, y: 105.1, r: 1.8 },
  { x: 73.2, y: 106.8, r: 1.6 },
  { x: 98.4, y: 106.4, r: 1.7 },
  { x: 60.8, y: 106.7, r: 1.6 },
];

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const smooth = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
const fmt = (n: number) => n.toFixed(1);

function sampleCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, steps = 12): Curve {
  const pts: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt ** 3 * p0[0] + 3 * mt * mt * t * p1[0] + 3 * mt * t * t * p2[0] + t ** 3 * p3[0];
    const y = mt ** 3 * p0[1] + 3 * mt * mt * t * p1[1] + 3 * mt * t * t * p2[1] + t ** 3 * p3[1];
    pts.push([x, y]);
  }
  return { pts };
}

function pointAt(curve: Curve, u: number): { x: number; y: number; tx: number; ty: number } {
  const { pts } = curve;
  const clamped = clamp(u);
  const scaled = clamped * (pts.length - 1);
  const idx = Math.min(Math.floor(scaled), pts.length - 2);
  const f = scaled - idx;
  const [x0, y0] = pts[idx];
  const [x1, y1] = pts[idx + 1];
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  return {
    x: x0 + dx * f,
    y: y0 + dy * f,
    tx: dx / len,
    ty: dy / len,
  };
}

/** 中心线 + 半宽序列 → 闭合锥形剪影路径。 */
function ribbonPath(curve: Curve, hws: number[]): string {
  const { pts } = curve;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    let dx: number;
    let dy: number;
    if (i === 0) {
      dx = pts[1][0] - x;
      dy = pts[1][1] - y;
    } else if (i === pts.length - 1) {
      dx = x - pts[i - 1][0];
      dy = y - pts[i - 1][1];
    } else {
      dx = pts[i + 1][0] - pts[i - 1][0];
      dy = pts[i + 1][1] - pts[i - 1][1];
    }
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const w = hws[i];
    left.push([x + nx * w, y + ny * w]);
    right.push([x - nx * w, y - ny * w]);
  }
  const poly = [...left, ...right.reverse()];
  return `M${poly.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join(" L")} Z`;
}

function buildLeafSlots(): LeafSlot[] {
  // 前 8 片严格挂载在主干/茎顶，保证月初第 1 天就算只完成 1–8 件也绝不浮空、轮廓柔美
  const slots: LeafSlot[] = [
    { host: "stem", u: 0.99, sideAngle: -32, petiole: 2.2, rx: 4.1, ry: 5.1, tone: 1, alwaysStem: true },
    { host: "stem", u: 0.97, sideAngle: 35, petiole: 2.2, rx: 3.9, ry: 4.9, tone: 2, alwaysStem: true },
    { host: "stem", u: 0.90, sideAngle: -58, petiole: 2.8, rx: 4.6, ry: 5.5, tone: 0, alwaysStem: true },
    { host: "stem", u: 0.86, sideAngle: 56, petiole: 2.6, rx: 4.4, ry: 5.2, tone: 1, alwaysStem: true },
    { host: "stem", u: 0.77, sideAngle: -64, petiole: 3.0, rx: 4.8, ry: 5.6, tone: 2, alwaysStem: true },
    { host: "stem", u: 0.72, sideAngle: 62, petiole: 2.9, rx: 4.7, ry: 5.5, tone: 0, alwaysStem: true },
    { host: "stem", u: 0.61, sideAngle: -68, petiole: 3.0, rx: 4.5, ry: 5.2, tone: 1, alwaysStem: true },
    { host: "stem", u: 0.56, sideAngle: 68, petiole: 2.8, rx: 4.4, ry: 5.1, tone: 2, alwaysStem: true },
  ];

  // 在 8 根主枝上按「由外到内错落交织」排布 52 片圆卵尤加利叶（总计 60 片基础叶）
  // 这样无论叶密度处于 20%、50% 还是 97%，新叶都自然分散在整棵树冠上，不会挤成一团
  const branchProfiles: readonly { u: number; side: number; petiole: number; rx: number; ry: number }[] = [
    { u: 0.96, side: -18, petiole: 2.4, rx: 4.8, ry: 5.8 },
    { u: 0.84, side: 46, petiole: 2.8, rx: 5.1, ry: 6.1 },
    { u: 0.68, side: -52, petiole: 3.1, rx: 5.4, ry: 6.4 },
    { u: 0.52, side: 56, petiole: 3.0, rx: 5.2, ry: 6.1 },
    { u: 0.36, side: -48, petiole: 2.8, rx: 4.9, ry: 5.8 },
    { u: 0.92, side: 38, petiole: 2.6, rx: 4.6, ry: 5.5 },
    { u: 0.74, side: 58, petiole: 3.0, rx: 4.7, ry: 5.6 },
  ];

  let seq = 0;
  for (let p = 0; p < branchProfiles.length; p++) {
    const prof = branchProfiles[p];
    for (let b = 0; b < BRANCH_SPECS.length; b++) {
      if (slots.length >= 60) break;
      const isLeft = BRANCH_SPECS[b].dx < 0;
      const sideSign = isLeft ? 1 : -1;
      // 略微错开左右与前后叶序，打造轻盈有机层次
      const tone = ((seq + b) % 3) as 0 | 1 | 2;
      const jitter = ((seq * 17) % 11) - 5;
      const sizeScale = b >= 6 ? 0.82 : b >= 4 ? 0.92 : 1.0;
      slots.push({
        host: b,
        u: clamp(prof.u - (b % 2) * 0.04, 0.24, 0.98),
        sideAngle: prof.side * sideSign + jitter,
        petiole: prof.petiole * sizeScale,
        rx: prof.rx * sizeScale,
        ry: prof.ry * sizeScale,
        tone,
      });
      seq++;
    }
  }
  return slots;
}

const LEAF_SLOTS = buildLeafSlots();

function makeLeafGeometry(
  hostCurve: Curve,
  u: number,
  sideAngle: number,
  petiole: number,
  rx: number,
  ry: number,
  tone: 0 | 1 | 2,
  key: string,
  scale = 1,
  isTender = false,
): RenderedLeaf {
  const { x: ax, y: ay, tx, ty } = pointAt(hostCurve, u);
  const baseRad = Math.atan2(ty, tx);
  const rad = baseRad + (sideAngle * Math.PI) / 180;
  const dirX = Math.cos(rad);
  const dirY = Math.sin(rad);

  const pLen = petiole * scale;
  const rrx = rx * scale;
  const rry = ry * scale;

  const bx = ax + dirX * pLen;
  const by = ay + dirY * pLen;
  const cx = bx + dirX * rry;
  const cy = by + dirY * rry;
  const tipX = bx + dirX * (rry * 1.9);
  const tipY = by + dirY * (rry * 1.9);
  const deg = (Math.atan2(dirY, dirX) * 180) / Math.PI + 90;

  return { key, ax, ay, cx, cy, bx, by, tipX, tipY, rx: rrx, ry: rry, deg, tone, isTender };
}

/** 圆卵尤加利叶路径（以 (0,0) 为叶心、上端为叶尖、下端接短叶柄）。 */
function eucalyptusBladePath(rx: number, ry: number): string {
  return [
    `M0,${fmt(-ry * 0.96)}`,
    `C${fmt(rx * 0.92)},${fmt(-ry * 0.72)} ${fmt(rx * 1.12)},${fmt(ry * 0.18)} ${fmt(rx * 0.42)},${fmt(ry * 0.84)}`,
    `C${fmt(rx * 0.18)},${fmt(ry * 1.02)} ${fmt(-rx * 0.18)},${fmt(ry * 1.02)} ${fmt(-rx * 0.42)},${fmt(ry * 0.84)}`,
    `C${fmt(-rx * 1.12)},${fmt(ry * 0.18)} ${fmt(-rx * 0.92)},${fmt(-ry * 0.72)} 0,${fmt(-ry * 0.96)}`,
    "Z",
  ].join(" ");
}

/** 按丰盈溢出量（doneCount - fullI）持续生成外围细嫩副枝，无硬天花板。 */
function buildSecondaryTwigs(overflow: number, branches: ComputedBranch[]): SecondaryTwig[] {
  if (overflow <= 0 || branches.length === 0) return [];
  // 每超出 5 件抽出 1 根细嫩副枝，无硬上限；同时按安全范围收敛坐标防止裁切
  const twigCount = Math.ceil(overflow / 5);
  const twigs: SecondaryTwig[] = [];

  for (let i = 0; i < twigCount; i++) {
    const branch = branches[i % branches.length];
    if (!branch || branch.progress < 0.35) continue;

    // 随层数轻微外扩，但始终留在 viewBox [12..148] × [10..98] 内
    const ring = Math.floor(i / branches.length);
    const u = clamp(0.76 + ((i * 3) % 5) * 0.05 - ring * 0.08, 0.45, 0.98);
    const anchor = pointAt(branch.curve, u);
    const baseAngle = Math.atan2(anchor.ty, anchor.tx);
    const sideSign = i % 2 === 0 ? -1 : 1;
    const spread = ((38 + ((i * 19) % 28)) * Math.PI) / 180;
    const len = 8.5 + (i % 3) * 2.1 + Math.min(4, ring * 1.5);
    const angle = baseAngle + sideSign * spread;

    const ex = clamp(anchor.x + Math.cos(angle) * len, 12, 148);
    const ey = clamp(anchor.y + Math.sin(angle) * len, 10, 96);
    const mx = (anchor.x + ex) * 0.5 + (i % 2 === 0 ? -1.8 : 1.8);
    const my = (anchor.y + ey) * 0.5 - 2.2;
    const curve = sampleCubic([anchor.x, anchor.y], [mx, my], [ex - Math.cos(angle) * 2, ey - Math.sin(angle) * 2], [ex, ey], 6);

    const leaves: RenderedLeaf[] = [
      makeLeafGeometry(curve, 0.62, sideSign * 44, 1.8, 3.6, 4.3, (i % 2 === 0 ? 2 : 1), `ab-${i}-a`, 0.88, true),
      makeLeafGeometry(curve, 0.98, -sideSign * 16, 1.6, 3.9, 4.6, 2, `ab-${i}-b`, 0.92, true),
    ];

    twigs.push({
      key: `twig-${i}`,
      d: `M${fmt(anchor.x)},${fmt(anchor.y)} Q${fmt(mx)},${fmt(my)} ${fmt(ex)},${fmt(ey)}`,
      leaves,
    });
  }
  return twigs;
}

export default function EucalyptusTree({
  growth,
  doneCount,
  width = 160,
  height = 120,
  fullI = TREE_CONFIG.fullI,
  showAmbientSun = false,
  pulseKey = 0,
  ambientPulseKey = 0,
  ariaLabel,
  className,
}: EucalyptusTreeProps) {
  // 仅在挂载后 pulseKey 实际递增时触发轻摇，避免初始挂载或撤销回放正向动效
  const prevPulseKeyRef = useRef(pulseKey);
  const [swaySeq, setSwaySeq] = useState(0);
  useLayoutEffect(() => {
    if (pulseKey !== prevPulseKeyRef.current) {
      prevPulseKeyRef.current = pulseKey;
      if (pulseKey > 0) setSwaySeq((n) => n + 1);
    }
  }, [pulseKey]);

  // 暖日入场（false -> true 淡入 300ms）与再打卡轻脉冲（保持 true 且 ambientPulseKey 递增）
  // 用 useLayoutEffect 在首帧绘制前切换类名，杜绝淡入前闪一下全亮
  const prevShowSunRef = useRef(showAmbientSun);
  const prevAmbientPulseRef = useRef(ambientPulseKey);
  const [sunAnim, setSunAnim] = useState<{ mode: "none" | "enter" | "pulse"; seq: number }>({
    mode: "none",
    seq: 0,
  });
  useLayoutEffect(() => {
    const wasShowing = prevShowSunRef.current;
    const pulseChanged = ambientPulseKey !== prevAmbientPulseRef.current;
    prevShowSunRef.current = showAmbientSun;
    prevAmbientPulseRef.current = ambientPulseKey;

    if (!showAmbientSun) {
      setSunAnim((prev) => (prev.mode === "none" ? prev : { mode: "none", seq: prev.seq }));
      return;
    }

    if (!wasShowing) {
      setSunAnim((prev) => ({ mode: "enter", seq: prev.seq + 1 }));
    } else if (pulseChanged && ambientPulseKey > 0) {
      setSunAnim((prev) => ({ mode: "pulse", seq: prev.seq + 1 }));
    }
  }, [showAmbientSun, ambientPulseKey]);

  const scene = useMemo(() => {
    const hVal = clamp(growth.height);
    const lVal = clamp(growth.leaf);
    const bVal = clamp(growth.bloom);
    const overflow = Math.max(0, doneCount - fullI);

    // 柔弧 S 型主干：即使 height=0 也保持轻巧静谧的萌芽基座（绝不空白/枯死）
    const stemH = hVal <= 0 ? 7.5 : 12 + 74 * Math.pow(hVal, 0.84);
    const sway = hVal <= 0 ? 0.2 : 0.45 + 0.55 * hVal;
    const trunkCurve = sampleCubic(
      [CX, GROUND_Y + 0.8],
      [CX - 6.8 * sway, GROUND_Y - stemH * 0.34],
      [CX + 5.6 * sway, GROUND_Y - stemH * 0.70],
      [CX - 1.1 * sway, GROUND_Y - stemH],
      14,
    );

    const baseHW = 1.45 + 3.4 * smooth(hVal / 0.82);
    const trunkHWs = trunkCurve.pts.map((_, idx) => {
      const u = idx / (trunkCurve.pts.length - 1);
      const body = baseHW * (0.24 + 0.76 * Math.pow(1 - u, 1.12));
      // 接近根部略微外扩形成自然根颈
      const flare = u < 0.18 ? baseHW * 0.26 * Math.pow(1 - u / 0.18, 1.6) : 0;
      return body + flare;
    });
    const trunkD = ribbonPath(trunkCurve, trunkHWs);

    // 树皮暗纹线（height > 0.16 显现，勾勒微弱受光体积感）
    let barkCreaseD: string | null = null;
    if (hVal > 0.16) {
      const pts: string[] = [];
      for (let i = 0; i <= 6; i++) {
        const u = 0.08 + (i / 6) * 0.54;
        const p = pointAt(trunkCurve, u);
        // 偏向左侧背光面轻微内收
        pts.push(`${i === 0 ? "M" : "L"}${fmt(p.x - baseHW * 0.28 * (1 - u * 0.5))},${fmt(p.y)}`);
      }
      barkCreaseD = pts.join(" ");
    }

    // 微展细根（height > 0.25 起柔和钻出地面）
    const rootP = smooth((hVal - 0.25) / 0.45);
    const roots: string[] = [];
    if (rootP > 0.02) {
      const lLen = 12 * rootP;
      const rLen = 10.5 * rootP;
      const leftRoot = sampleCubic(
        [CX - baseHW * 0.55, GROUND_Y - 1.2],
        [CX - baseHW - lLen * 0.38, GROUND_Y + 0.2],
        [CX - baseHW - lLen * 0.78, GROUND_Y + 1.5],
        [CX - baseHW - lLen, GROUND_Y + 2.2],
        6,
      );
      const rightRoot = sampleCubic(
        [CX + baseHW * 0.55, GROUND_Y - 1.2],
        [CX + baseHW + rLen * 0.36, GROUND_Y + 0.1],
        [CX + baseHW + rLen * 0.76, GROUND_Y + 1.4],
        [CX + baseHW + rLen, GROUND_Y + 1.9],
        6,
      );
      roots.push(ribbonPath(leftRoot, leftRoot.pts.map((_, i) => Math.max(0.25, baseHW * 0.34 * (1 - i / 6)))));
      roots.push(ribbonPath(rightRoot, rightRoot.pts.map((_, i) => Math.max(0.25, baseHW * 0.30 * (1 - i / 6)))));
    }

    // 计算当前已抽出的不对称主枝
    const branches: ComputedBranch[] = [];
    const branchMap = new Map<number, ComputedBranch>();
    for (const spec of BRANCH_SPECS) {
      const prog = smooth((hVal - spec.startH) / 0.26);
      if (prog <= 0.06) continue;
      const anchor = pointAt(trunkCurve, spec.u);
      const lenScale = 0.22 + 0.78 * prog;
      const ex = anchor.x + spec.dx * lenScale;
      const ey = anchor.y + spec.dy * lenScale;
      const c1: Pt = [anchor.x + spec.dx * lenScale * spec.c1x, anchor.y + spec.dy * lenScale * spec.c1y];
      const c2: Pt = [anchor.x + spec.dx * lenScale * spec.c2x, anchor.y + spec.dy * lenScale * spec.c2y];
      const curve = sampleCubic([anchor.x, anchor.y], c1, c2, [ex, ey], 8);
      const bHW = Math.max(0.65, baseHW * spec.widthRatio * (0.5 + 0.5 * prog));
      const computed: ComputedBranch = { spec, curve, progress: prog, baseHW: bHW };
      branches.push(computed);
      branchMap.set(spec.id, computed);
    }

    // 叶片严格只挂载到当前已存在的宿主（主干/茎顶 或 已伸出的主枝），绝不浮空
    const availableSlots = LEAF_SLOTS.filter((slot) => slot.host === "stem" || branchMap.has(slot.host));
    const targetLeafCount =
      doneCount <= 0
        ? 0
        : Math.min(availableSlots.length, 1 + Math.round(lVal * (LEAF_SLOTS.length - 1)));

    const leafScale = 0.72 + 0.32 * smooth(hVal / 0.65);
    const leaves: RenderedLeaf[] = [];
    for (let i = 0; i < targetLeafCount; i++) {
      const slot = availableSlots[i];
      const hostCurve = slot.host === "stem" ? trunkCurve : branchMap.get(slot.host)!.curve;
      // 早春矮芽略微轻巧，长大后圆润饱满
      const individualScale = slot.alwaysStem ? Math.min(1, leafScale * 0.96) : leafScale;
      leaves.push(
        makeLeafGeometry(
          hostCurve,
          slot.u,
          slot.sideAngle,
          slot.petiole,
          slot.rx,
          slot.ry,
          slot.tone,
          `leaf-${i}`,
          individualScale,
        ),
      );
    }

    // 若本月尚无完成记录（height=0, doneCount=0），在芽尖留两枚极小的静默嫩芽瓣
    const sleepingBud = doneCount <= 0;
    const tip = pointAt(trunkCurve, 1);

    // 暖金小果簇（bloom > 0，绑定在当前活跃分枝上）
    const bloomClusters: BloomCluster[] = [];
    if (bVal > 0) {
      const activeAnchors = BLOOM_ANCHORS.filter((a) => branchMap.has(a.branchId));
      const showClusters = Math.max(1, Math.round(bVal * activeAnchors.length));
      for (let i = 0; i < Math.min(showClusters, activeAnchors.length); i++) {
        const a = activeAnchors[i];
        const b = branchMap.get(a.branchId)!;
        const p = pointAt(b.curve, a.u);
        const s = smooth(clamp((bVal - i * 0.1) / 0.25));
        if (s <= 0.1) continue;
        bloomClusters.push({
          key: `bloom-${a.branchId}`,
          x: p.x,
          y: p.y,
          berries: a.berries.map((br) => ({
            dx: br.dx * (0.7 + 0.3 * s),
            dy: br.dy * (0.7 + 0.3 * s),
            r: br.r * (0.65 + 0.35 * s),
          })),
        });
      }
    }

    // 丰盈叠生层：超出 fullI 后抽出外围细嫩副枝 + 最多 5 颗根部落果
    const secondaryTwigs = buildSecondaryTwigs(overflow, branches);
    const fallenCount = overflow > 0 ? Math.min(5, Math.ceil(overflow / 8)) : 0;

    // 软椭圆根部阴影尺寸随生长自然拓宽
    const shadowRx = 10 + 16 * smooth(Math.max(hVal, lVal * 0.6));
    const shadowRy = 2.1 + 1.4 * smooth(hVal);

    return {
      trunkD,
      barkCreaseD,
      roots,
      branches,
      leaves,
      secondaryTwigs,
      bloomClusters,
      fallenCount,
      sleepingBud,
      tip,
      shadowRx,
      shadowRy,
    };
  }, [growth.height, growth.leaf, growth.bloom, doneCount, fullI]);

  // 按三阶灰绿排序绘制：深色背叶 → 中调主叶 → 浅银前叶，形成自然前后纵深
  const renderLeafList = (list: RenderedLeaf[]) =>
    [0, 1, 2].map((toneLayer) =>
      list
        .filter((lf) => lf.tone === toneLayer)
        .map((lf) => {
          const fill =
            lf.tone === 0
              ? "var(--tree-leaf-deep)"
              : lf.tone === 1
                ? "var(--tree-leaf-mid)"
                : "var(--tree-leaf-light)";
          return (
            <g key={lf.key} opacity={lf.isTender ? 0.92 : 1}>
              {/* 短叶柄：直接连接宿主枝/干坐标 */}
              <path
                d={`M${fmt(lf.ax)},${fmt(lf.ay)} Q${fmt((lf.ax + lf.bx) * 0.5)},${fmt((lf.ay + lf.by) * 0.5 + 0.8)} ${fmt(lf.bx)},${fmt(lf.by)}`}
                fill="none"
                stroke="var(--tree-bark)"
                strokeWidth="0.7"
                strokeLinecap="round"
                opacity="0.72"
              />
              {/* 圆卵尤加利叶面 */}
              <g transform={`translate(${fmt(lf.cx)} ${fmt(lf.cy)}) rotate(${fmt(lf.deg)})`}>
                <path d={eucalyptusBladePath(lf.rx, lf.ry)} fill={fill} />
                {/* 极细中脉 */}
                <path
                  d={`M0,${fmt(lf.ry * 0.72)} L0,${fmt(-lf.ry * 0.58)}`}
                  fill="none"
                  stroke="var(--tree-vein)"
                  strokeWidth="0.55"
                  strokeLinecap="round"
                />
              </g>
            </g>
          );
        }),
    );

  return (
    <svg
      className={className ? `euca-tree ${className}` : "euca-tree"}
      viewBox="0 0 160 120"
      width={width}
      height={height}
      role="img"
      aria-label={ariaLabel ?? "本月尤加利树"}
    >
      {/* 氛围层：今日至少完成 1 次习惯时在树冠右上方点亮极简暖日（坐标独立，不随树体摇曳） */}
      <g data-layer="ambient" className="euca-ambient">
        {showAmbientSun && (
          <g transform={`translate(${SUN_CX} ${SUN_CY})`}>
            <g
              key={`sun-${sunAnim.seq}`}
              className={
                sunAnim.mode === "enter"
                  ? "euca-sun euca-sun-enter"
                  : sunAnim.mode === "pulse"
                    ? "euca-sun euca-sun-pulse"
                    : "euca-sun"
              }
            >
              <circle cx="0" cy="0" r={SUN_DISC_R} fill="var(--tree-sun)" />
              {SUN_RAYS.map((ray, idx) => (
                <line
                  key={idx}
                  x1={fmt(ray.x1)}
                  y1={fmt(ray.y1)}
                  x2={fmt(ray.x2)}
                  y2={fmt(ray.y2)}
                  stroke="var(--tree-sun-ray)"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              ))}
            </g>
          </g>
        )}
      </g>

      {/* 保持首版修长比例，绕根部中心等比例放大至画布更饱满（配合侧栏 176×132 约放大 1.23×） */}
      <g transform="translate(80 111) scale(1.12) translate(-80 -104)">
      {/* 根部柔影固定在地面，不随树体摇曳倾斜 */}
      <ellipse
        cx={CX}
        cy={GROUND_Y + 1.2}
        rx={fmt(scene.shadowRx)}
        ry={fmt(scene.shadowRy)}
        fill="var(--tree-shadow)"
      />
      <g
        key={`body-${swaySeq}`}
        className={swaySeq > 0 ? "euca-tree-body euca-sway" : "euca-tree-body"}
      >
      {/* 树干层：微展细根 + S 型锥形干 + 树皮暗纹 */}
      <g data-layer="trunk" className="euca-trunk">
        {scene.roots.map((d, idx) => (
          <path key={`root-${idx}`} d={d} fill="var(--tree-bark)" />
        ))}
        <path d={scene.trunkD} fill="var(--tree-bark)" />
        {scene.barkCreaseD && (
          <path
            d={scene.barkCreaseD}
            fill="none"
            stroke="var(--tree-bark-shade)"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
        )}
      </g>

      {/* 分枝层：不对称有机主枝 + 丰盈外围细嫩副枝 */}
      <g data-layer="branches" className="euca-branches">
        {scene.branches.map((b) => (
          <path
            key={`branch-${b.spec.id}`}
            d={ribbonPath(
              b.curve,
              b.curve.pts.map((_, i) => {
                const u = i / (b.curve.pts.length - 1);
                return Math.max(0.28, b.baseHW * (1 - 0.76 * u));
              }),
            )}
            fill="var(--tree-bark)"
          />
        ))}
        {scene.secondaryTwigs.map((tw) => (
          <path
            key={tw.key}
            d={tw.d}
            fill="none"
            stroke="var(--tree-bark)"
            strokeWidth="0.85"
            strokeLinecap="round"
            opacity="0.86"
          />
        ))}
      </g>

      {/* 叶片层：三阶尤加利灰绿圆卵叶 + 丰盈新叶 */}
      <g data-layer="leaves" className="euca-leaves">
        {scene.sleepingBud ? (
          <g transform={`translate(${fmt(scene.tip.x)} ${fmt(scene.tip.y)})`}>
            <ellipse cx="-2.4" cy="-1.6" rx="2.6" ry="3.2" fill="var(--tree-leaf-mid)" transform="rotate(-38 -2.4 -1.6)" opacity="0.88" />
            <ellipse cx="2.3" cy="-1.8" rx="2.4" ry="3.0" fill="var(--tree-leaf-light)" transform="rotate(36 2.3 -1.8)" opacity="0.9" />
          </g>
        ) : (
          <>
            {renderLeafList(scene.leaves)}
            {scene.secondaryTwigs.map((tw) => (
              <g key={`${tw.key}-leaves`}>{renderLeafList(tw.leaves)}</g>
            ))}
          </>
        )}
      </g>

      {/* 花果层：枝梢暖金小果簇 + 超满叶后落于根影旁的最多 5 颗金果 */}
      <g data-layer="bloom" className="euca-bloom">
        {scene.bloomClusters.map((cluster) => (
          <g key={cluster.key} transform={`translate(${fmt(cluster.x)} ${fmt(cluster.y)})`}>
            {cluster.berries.map((br, idx) => (
              <g key={idx}>
                <line
                  x1="0"
                  y1="0"
                  x2={fmt(br.dx)}
                  y2={fmt(br.dy)}
                  stroke="var(--tree-bark)"
                  strokeWidth="0.6"
                  opacity="0.7"
                />
                <circle cx={fmt(br.dx)} cy={fmt(br.dy)} r={fmt(br.r)} fill="var(--tree-bloom)" />
                <circle
                  cx={fmt(br.dx - br.r * 0.28)}
                  cy={fmt(br.dy - br.r * 0.28)}
                  r={fmt(br.r * 0.34)}
                  fill="var(--tree-bloom-hi)"
                  opacity="0.85"
                />
              </g>
            ))}
          </g>
        ))}
        {FALLEN_BERRIES.slice(0, scene.fallenCount).map((fb, idx) => (
          <g key={`fallen-${idx}`}>
            <ellipse
              cx={fmt(fb.x)}
              cy={fmt(fb.y + fb.r * 0.72)}
              rx={fmt(fb.r * 1.15)}
              ry={fmt(fb.r * 0.38)}
              fill="var(--tree-shadow)"
              opacity="0.65"
            />
            <circle cx={fmt(fb.x)} cy={fmt(fb.y)} r={fmt(fb.r)} fill="var(--tree-bloom)" />
            <circle
              cx={fmt(fb.x - fb.r * 0.28)}
              cy={fmt(fb.y - fb.r * 0.28)}
              r={fmt(fb.r * 0.32)}
              fill="var(--tree-bloom-hi)"
              opacity="0.8"
            />
          </g>
        ))}
      </g>
      </g>
      </g>
    </svg>
  );
}
