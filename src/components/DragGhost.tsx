// 0.1.20 / 2.0：拖拽浮层（drag-ghost）共享组件——方案 C（Raycast 紧凑高反差无旋转卡片）。
// 通过 Portal 挂到 body，避免 .main-shell 的 backdrop-filter 变成 position: fixed 包含块导致光标偏移。
import { createPortal } from "react-dom";
import type { Transaction } from "../types/transaction";
import { deadlineText } from "../utils/txText";

export interface DragGhostProps {
  tx: Transaction | null;
  pos: { x: number; y: number } | null;
}

export default function DragGhost({ tx, pos }: DragGhostProps) {
  if (!pos || !tx) return null;
  return createPortal(
    <div className="drag-ghost" style={{ left: pos.x, top: pos.y }}>
      <span className="tx-title">{tx.title}</span>
      <span className="drag-ghost-tag">
        {tx.deadline_type !== "none" ? deadlineText(tx) : "移动中"}
      </span>
    </div>,
    document.body,
  );
}
