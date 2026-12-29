// 2.0：底部居中毛玻璃批操作胶囊（仅多选态由调用方渲染）。
// 视觉复用 1.3.3 起 Next 视图已验证的 .batch-bar-floating，后续各列表视图统一走这里，
// 不再出现行内虚线批操作条。「移动到…」下拉与 ListToolbar 行为一致（点外部关闭）。
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { motion, useIsPresent } from "framer-motion";
import type { Category } from "../../types/transaction";
import { CATEGORIES, CATEGORY_LABELS } from "../../types/transaction";
import {
  BATCH_BAR_ANIMATE,
  BATCH_BAR_EXIT,
  BATCH_BAR_INITIAL,
  BATCH_BAR_TRANSITION,
} from "../../utils/motion";

export interface BatchBarProps {
  count: number;
  onSelectAll: () => void;
  selectAllTitle?: string;
  onCancel: () => void;
  onMove?: (cat: Category) => void; // 传入才显示「移动到…」
  extra?: ReactNode; // 移动与删除之间的视图专属内容（如 Project 的提示）
  onDelete: () => void;
}

export default function BatchBar({
  count,
  onSelectAll,
  selectAllTitle,
  onCancel,
  onMove,
  extra,
  onDelete,
}: BatchBarProps) {
  const moveRef = useRef<HTMLDivElement>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const isPresent = useIsPresent();

  useEffect(() => {
    if (!moveOpen || !isPresent) return;
    const handler = (e: MouseEvent) => {
      if (moveRef.current && !moveRef.current.contains(e.target as Node)) setMoveOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [moveOpen, isPresent]);

  return createPortal(
    <div className="batch-bar-anchor" style={isPresent ? undefined : { pointerEvents: "none" }}>
      <motion.div
        className="batch-bar batch-bar-floating"
        role="toolbar"
        aria-label="批量操作"
        initial={BATCH_BAR_INITIAL}
        animate={BATCH_BAR_ANIMATE}
        exit={BATCH_BAR_EXIT}
        transition={BATCH_BAR_TRANSITION}
      >
        <span className="batch-count">已选 {count} 项</span>
        <span className="batch-sep" aria-hidden="true" />
        <button type="button" className="btn-ghost" onClick={onSelectAll} title={selectAllTitle}>
          全选
        </button>
        <button type="button" className="btn-ghost" onClick={onCancel}>
          取消
        </button>
        {onMove && (
          <div className="dropdown" ref={moveRef}>
            <button
              type="button"
              className="btn-ghost dropdown-toggle"
              disabled={count === 0}
              onClick={() => setMoveOpen((v) => !v)}
            >
              移动到…
            </button>
            {moveOpen && count > 0 && (
              <div className="dropdown-menu">
                {CATEGORIES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setMoveOpen(false);
                      onMove(c);
                    }}
                  >
                    {CATEGORY_LABELS[c]}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {extra}
        <button
          type="button"
          className="btn-danger"
          onClick={onDelete}
          disabled={count === 0}
          title="删除所选事务，可在提示条里撤销"
        >
          删除（{count}）
        </button>
      </motion.div>
    </div>,
    document.body,
  );
}
