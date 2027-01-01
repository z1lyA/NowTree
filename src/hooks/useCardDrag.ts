// 1.8.0：倒数日卡片网格的 Pointer Events 拖拽排序原语（避开 WebView2 原生 HTML5 DnD 禁止光标）。
// 双通道起拖：移动满 4px 立刻起拖，或原地按住满 180ms 自动浮起（对齐全站长按手感）。
// 激活拖拽时冻结初始槽位矩形做命中检测（防布局移动触发反馈抖动），
// 并在卡片间隙按就近槽位边界吸附（消除 12px 间隙死区），让其余卡片平滑滑位、落点留出等大空槽。
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export type DragGroupKey = "pinned" | "normal";

export interface SlotRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

interface DragState {
  id: number;
  group: DragGroupKey;
  ids: number[];
  fromIdx: number;
  targetIdx: number;
  slots: SlotRect[];
  startX: number;
  startY: number;
  activated: boolean;
  timer: number | null;
  onCommit: (group: DragGroupKey, nextOrderIds: number[]) => void;
}

export const DRAG_THRESHOLD_PX = 4;
export const CARD_LONG_PRESS_MS = 180;
export const GAP_SNAP_MARGIN_PX = 24;

export function moveIdToTarget(ids: number[], fromId: number, toId: number): number[] {
  const fromIdx = ids.indexOf(fromId);
  const toIdx = ids.indexOf(toId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return ids;
  const next = [...ids];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function moveIndex(ids: number[], fromIdx: number, toIdx: number): number[] {
  if (
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= ids.length ||
    toIdx >= ids.length ||
    fromIdx === toIdx
  ) {
    return ids;
  }
  const next = [...ids];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

function captureSlotRects(group: DragGroupKey, ids: number[]): SlotRect[] {
  const rectById = new Map<number, SlotRect>();
  const nodes = document.querySelectorAll<HTMLElement>(
    `[data-countdown-id][data-drag-group="${group}"]`,
  );
  for (const el of nodes) {
    const id = Number(el.dataset.countdownId);
    if (!Number.isFinite(id)) continue;
    const r = el.getBoundingClientRect();
    rectById.set(id, { left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }
  return ids
    .map((id) => rectById.get(id))
    .filter((r): r is SlotRect => r != null);
}

/** 命中检测：优先精确落入槽位矩形，否则在 GAP_SNAP_MARGIN_PX 内按就近槽位边界吸附（跨中线即换位）。 */
export function hitSlotIndex(
  x: number,
  y: number,
  slots: SlotRect[],
  marginPx: number = GAP_SNAP_MARGIN_PX,
): number | null {
  for (let i = 0; i < slots.length; i++) {
    const r = slots[i];
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
      return i;
    }
  }
  let bestIdx: number | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < slots.length; i++) {
    const r = slots[i];
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    const dist = Math.hypot(dx, dy);
    if (dist <= marginPx && dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function clearPendingTimer(s: DragState | null): void {
  if (s?.timer != null) {
    window.clearTimeout(s.timer);
    s.timer = null;
  }
}

export function useCardDrag() {
  const [dragId, setDragId] = useState<number | null>(null);
  const [dragGroup, setDragGroup] = useState<DragGroupKey | null>(null);
  const [previewIds, setPreviewIds] = useState<number[] | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const stateRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);

  const activate = (s: DragState, clientX: number, clientY: number) => {
    if (s.activated || stateRef.current !== s) return;
    clearPendingTimer(s);
    s.activated = true;
    suppressClickRef.current = true;
    s.slots = captureSlotRects(s.group, s.ids);
    setDragId(s.id);
    setDragGroup(s.group);
    setPreviewIds(s.ids);
    setDragPos({ x: clientX, y: clientY });
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const s = stateRef.current;
      if (!s) return;
      if (!s.activated) {
        if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) < DRAG_THRESHOLD_PX) return;
        activate(s, e.clientX, e.clientY);
        return;
      }
      setDragPos({ x: e.clientX, y: e.clientY });
      const hit = hitSlotIndex(e.clientX, e.clientY, s.slots);
      if (hit != null && hit !== s.targetIdx && hit < s.ids.length) {
        s.targetIdx = hit;
        setPreviewIds(moveIndex(s.ids, s.fromIdx, hit));
      }
    };

    const finish = () => {
      const s = stateRef.current;
      clearPendingTimer(s);
      stateRef.current = null;
      if (s?.activated && s.targetIdx !== s.fromIdx) {
        s.onCommit(s.group, moveIndex(s.ids, s.fromIdx, s.targetIdx));
      }
      setDragId(null);
      setDragGroup(null);
      setPreviewIds(null);
      setDragPos(null);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      clearPendingTimer(stateRef.current);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, []);

  const startDrag = (
    e: ReactPointerEvent<HTMLElement>,
    id: number,
    group: DragGroupKey,
    ids: number[],
    onCommit: (group: DragGroupKey, nextOrderIds: number[]) => void,
  ) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, select, a, [data-no-drag]")) return;
    const fromIdx = ids.indexOf(id);
    if (fromIdx === -1) return;
    clearPendingTimer(stateRef.current);
    suppressClickRef.current = false;
    const s: DragState = {
      id,
      group,
      ids: [...ids],
      fromIdx,
      targetIdx: fromIdx,
      slots: [],
      startX: e.clientX,
      startY: e.clientY,
      activated: false,
      timer: null,
      onCommit,
    };
    stateRef.current = s;
    s.timer = window.setTimeout(() => {
      activate(s, s.startX, s.startY);
    }, CARD_LONG_PRESS_MS);
  };

  const consumeSuppressedClick = () => {
    if (!suppressClickRef.current) return false;
    suppressClickRef.current = false;
    return true;
  };

  return { dragId, dragGroup, previewIds, dragPos, startDrag, consumeSuppressedClick };
}
