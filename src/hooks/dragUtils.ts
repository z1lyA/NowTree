// 共享拖拽底层原语（0.1.19）：useListDrag 与 NextView.startSlotDrag 共用。
// 把两套装里「字面重复、行为一致」的纯几何/查找逻辑抽出来，消除真正的重复，
// 又完全不动任何已验证的拖拽行为（编排逻辑、class 高亮、计时器都留在各自文件）。
export const LONG_PRESS_MS = 220; // 长按阈值
export const DRAG_THRESHOLD = 10; // 长按前移动超过此像素视为滑动/滚动，取消拖拽
export const AUTOSCROLL_EDGE_PX = 52; // 拖到列表上下边缘多近才触发自动滚动
export const AUTOSCROLL_STEP_PX = 3; // 自动滚动每帧滚动的像素（正负表示方向）
export const HALF_HYSTERESIS_PX = 4; // 1.4.0：中线 ±4px 内保持上次上/下半判定，避免手抖导致绿线与落点跳变
export const DROP_SLOT_GAP_PX = 38; // 2.0 方案 C：空槽让位高度，必须与 index.css 中 .drag-over-top/bottom 的 margin 一致

// 拖拽行的列表根（.tx-list 或 .tx-children），用于限定自动滚动的首末行。
export function listRootOf(el: Element | null): HTMLElement | null {
  return el?.closest(".tx-list, .tx-children") as HTMLElement | null;
}

// 向上找到实际可滚动祖先（overflow-y: auto/scroll），而非硬编码 .tx-list。
// Inbox/Category/Project 的滚动容器是 .sub-panel，Next 是 .tx-list。
export function findScrollableAncestor(el: Element | null): HTMLElement | null {
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    if (overflowY === "auto" || overflowY === "scroll") {
      return cur as HTMLElement;
    }
    cur = cur.parentElement;
  }
  return null;
}

export interface RowRect {
  id: number;
  top: number;
  height: number;
}

// 2.0 方案 C：将「已被空槽 margin 推开」的实时矩形还原为未让位的逻辑坐标，
// 彻底消除 margin-top/bottom 推开目标行后导致的命中失配与高频闪烁死循环。
export function unshiftRowRects(
  items: { id: number; top: number; height: number; overTop: boolean; overBottom: boolean }[],
  gapPx: number = DROP_SLOT_GAP_PX,
): RowRect[] {
  let shift = 0;
  const out: RowRect[] = [];
  for (const item of items) {
    if (item.overTop) shift += gapPx;
    out.push({ id: item.id, top: item.top - shift, height: item.height });
    if (item.overBottom) shift += gapPx;
  }
  return out;
}

// 2.0 方案 C：在容器内按「未让位的逻辑坐标」命中最近行 + 稳定上/下半判定。
export function hitRowUnshifted(
  root: Element | null | undefined,
  clientY: number,
  valid: Set<number> | null,
  selfId: number,
  prev: { id: number | null; half: "top" | "bottom" | null } | null,
): { id: number | null; half: "top" | "bottom" } {
  if (!root) return { id: null, half: "top" };
  const allEls = Array.from(root.querySelectorAll("[data-drag-idx]")) as HTMLElement[];
  // 注意：必须按完整 DOM 顺序累计 shift，因为任何兄弟行展开的 margin 都会推开后续行
  const rawItems = allEls.map((el) => {
    const r = el.getBoundingClientRect();
    return {
      id: Number(el.dataset.dragIdx),
      top: r.top,
      height: r.height,
      overTop: el.classList.contains("drag-over-top"),
      overBottom: el.classList.contains("drag-over-bottom"),
    };
  });
  const unshifted = unshiftRowRects(rawItems);
  const candidateIds = new Set(
    unshifted
      .filter((r) => r.id !== selfId && (!valid || valid.has(r.id)))
      .map((r) => r.id),
  );
  const bestId = nearestRowId(unshifted, clientY, candidateIds, selfId);
  if (bestId == null) return { id: null, half: "top" };
  const bestRect = unshifted.find((r) => r.id === bestId)!;
  const rawHalf = stabilizeRowHalf(prev, bestId, bestRect.top, bestRect.height, clientY);
  // 2.0 归一：将「上一行的 bottom」统一收口为「下一行的 top」，
  // 使两行之间的接缝永远只有唯一落点状态，彻底消除跨缝 1px 微移的轻微跳动。
  if (rawHalf === "bottom") {
    const candidateList = unshifted.filter((r) => candidateIds.has(r.id));
    const pos = candidateList.findIndex((r) => r.id === bestId);
    if (pos >= 0 && pos + 1 < candidateList.length) {
      return { id: candidateList[pos + 1].id, half: "top" };
    }
  }
  return { id: bestId, half: rawHalf };
}

// 给定行元素几何与光标 Y，判定上半 / 下半（落点插入方向：top=插上、bottom=插下）。
export function rowHalfOf(rectTop: number, rectHeight: number, clientY: number): "top" | "bottom" {
  return clientY < rectTop + rectHeight / 2 ? "top" : "bottom";
}

// 1.4.0：带滞后的上/下半判定——在同一行上且光标距中线在 hysteresisPx 内时，维持上次方向，
// 防止松手瞬间 1-2px 微抖让预览绿线和最终落点翻面。
export function stabilizeRowHalf(
  prev: { id: number | null; half: "top" | "bottom" | null } | null,
  nextId: number,
  rectTop: number,
  rectHeight: number,
  clientY: number,
  hysteresisPx: number = HALF_HYSTERESIS_PX,
): "top" | "bottom" {
  if (prev && prev.id === nextId && prev.half != null) {
    const mid = rectTop + rectHeight / 2;
    if (Math.abs(clientY - mid) <= hysteresisPx) return prev.half;
  }
  return rowHalfOf(rectTop, rectHeight, clientY);
}

// 纯函数：在候选行里找「最接近光标 Y」的行 id（带 valid 过滤、排除自身 id）。
// 1.4.0：改按到行上下边界区间 [top, bottom] 的垂直距离判定，不再比较到中心点的距离；
// 否则高行（带备注/日期）与矮行之间的缝隙会被中心点更近的矮行抢走，导致落点跳行。
export function nearestRowId(
  rows: RowRect[],
  clientY: number,
  valid: Set<number>,
  selfId: number,
): number | null {
  let best: number | null = null;
  let minDist = Infinity;
  for (const r of rows) {
    if (!valid.has(r.id) || r.id === selfId) continue;
    const bottom = r.top + r.height;
    const dist = clientY < r.top ? r.top - clientY : clientY > bottom ? clientY - bottom : 0;
    if (dist < minDist) {
      minDist = dist;
      best = r.id;
      if (dist === 0) break;
    }
  }
  return best;
}

// DOM 包装：在某容器内收集所有 data-drag-idx 行的几何，找出最近行元素。
// valid 为 null 时仅排除自身（NextView 的用法：目标栏内所有行皆合法落点）；
// 否则额外要求 id 在 valid 集合内（useListDrag 的用法：排除跨组行）。
// root 允许 undefined（调用处 `a ?? b ?? el?.closest(...)` 在 el 为 null 时会得 undefined）。
export function nearestRowEl(
  root: Element | null | undefined,
  clientY: number,
  valid: Set<number> | null,
  selfId: number,
): HTMLElement | null {
  if (!root) return null;
  const rects: RowRect[] = (Array.from(root.querySelectorAll("[data-drag-idx]")) as HTMLElement[])
    .filter((r) => {
      const id = Number(r.dataset.dragIdx);
      if (id === selfId) return false;
      if (valid && !valid.has(id)) return false;
      return true;
    })
    .map((r) => {
      const rect = r.getBoundingClientRect();
      return { id: Number(r.dataset.dragIdx), top: rect.top, height: rect.height };
    });
  const best = nearestRowId(rects, clientY, new Set(rects.map((r) => r.id)), selfId);
  if (best == null) return null;
  return root.querySelector(`[data-drag-idx="${best}"]`) as HTMLElement | null;
}

// 拖拽视觉托管：进入/退出拖拽时统一设置 body 的 userSelect / cursor 与 dragging-active class。
// useListDrag 与 NextView.startSlotDrag 共用，确保两类拖拽的手感（禁止选区、抓取光标、全局 class）一致。
// 对应报告候选 E「共享生命周期与高亮托管」。
export function enterDragVisuals() {
  document.body.style.userSelect = "none";
  document.body.style.cursor = "grabbing";
  document.body.classList.add("dragging-active");
}

export function exitDragVisuals() {
  const wasDragging = document.body.classList.contains("dragging-active");
  document.body.style.userSelect = "";
  document.body.style.cursor = "";
  document.body.classList.remove("dragging-active");
  // 仅在真正进入过拖拽后释放被拖行的 DOM 焦点，避免 pointerdown 赋予的焦点在松手后让 :focus-within / :focus-visible 持续高亮；
  // 普通单击/未达长按阈值取消时不动焦点，保留键盘操作体验。
  if (wasDragging) {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.matches("[data-tx-row-body]")) {
      active.blur();
    }
  }
}

// 长按/拖拽进行中，若位移超过阈值则视为「滑动 / 滚动 / 选择文字」而非拖拽，应取消。
// 两套装都需此判定，抽为单一真相源避免阈值漂移。
export function isBeyondThreshold(dx: number, dy: number): boolean {
  return Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD;
}

// 1.5.0：光标进入底部悬浮投递区（.drop-dock 及其紧邻小缓冲）时暂停列表自动滚动，
// 避免拖向垃圾桶 / 加入 Next / 最小启动按钮时背景列表仍在滚动造成割裂感。
export function isInDropDockZone(x: number, y: number, padX = 16, padY = 12): boolean {
  const dock = document.querySelector(".drop-dock");
  if (!dock) return false;
  const r = dock.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return false;
  return x >= r.left - padX && x <= r.right + padX && y >= r.top - padY && y <= r.bottom + padY;
}
