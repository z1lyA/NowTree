// 0.1.20 / 2.0：共享事务条组件。
// 2.0 改为扁平细分隔线清单 + 双行信息层级（第 1 行标题+行尾操作，第 2 行裸排 .tx-meta 线性图标）
// + 常规行主体可单击/Enter 编辑（data-tx-row-body，避开全局 Enter 快速新建）。
import { type HTMLAttributes, type ReactNode } from "react";
import { motion, useAnimationControls, type HTMLMotionProps } from "framer-motion";
import type { Transaction } from "../types/transaction";
import { txMetaItems } from "../services/txMeta";
import { playCheckSound } from "../utils/checkSound";
import {
  CHECK_POP_SPRING,
  ROW_ANIMATE,
  ROW_EXIT,
  ROW_INITIAL,
  ROW_TRANSITION,
} from "../utils/motion";
import Icon from "./common/Icon";
import Note from "./Note";

type GutterMode = "sel" | "done" | "none";

// 左侧勾选 / 完成框。mode==="none" 时不渲染（如 Inbox 非多选 / Project 父项非多选）
export function TxGutter({
  mode,
  selected = false,
  onToggleSelect,
  done = false,
  doneDisabled = false,
  onToggleDone,
}: {
  mode: GutterMode;
  selected?: boolean;
  onToggleSelect?: () => void;
  done?: boolean;
  doneDisabled?: boolean;
  onToggleDone?: () => void;
}) {
  const ringControls = useAnimationControls();
  if (mode === "none") return null;
  return (
    <div className="tx-gutter">
      {mode === "sel" ? (
        <label
          className="sel-box"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect?.();
          }}
        >
          <input type="radio" checked={selected} onChange={() => {}} />
        </label>
      ) : (
        <motion.label
          className="done-box"
          title={doneDisabled ? "已完成（请使用撤销条撤回）" : "标记完成"}
          onClick={(e) => e.stopPropagation()}
          whileTap={doneDisabled ? undefined : { scale: 0.86 }}
          transition={CHECK_POP_SPRING}
        >
          <motion.input
            type="checkbox"
            checked={done}
            disabled={doneDisabled}
            animate={ringControls}
            onChange={(e) => {
              if (doneDisabled) return;
              // 仅「勾上」时播放音效与弹性反馈；取消勾选保持静默。
              if (e.target.checked) {
                playCheckSound();
                void ringControls.start({
                  scale: [0.82, 1.18, 1],
                  transition: { duration: 0.24, times: [0, 0.55, 1] },
                });
              }
              onToggleDone?.();
            }}
          />
        </motion.label>
      )}
    </div>
  );
}

export function TxMain({
  tx,
  showMeta = true,
  showSource = false,
  onDeferDeadline,
  leadingSlot,
  trailingSlot,
  onTitleClick,
  expandedNoteId,
  setExpandedNoteId,
}: {
  tx: Transaction;
  showMeta?: boolean; // 是否渲染截止 / 提醒（Inbox 行传 false）
  showSource?: boolean; // 是否渲染「来源」标签（next_action / Next 视图传 true）
  onDeferDeadline?: () => void; // 1.7.2：仅 Next 视图传入；悬停未逾期期限标签原地变为「推迟到明天」
  leadingSlot?: ReactNode; // tx-line 内、标题前的元素（如 Project 折叠箭头）
  trailingSlot?: ReactNode; // tx-line 末尾元素（如 Project 进度条）
  onTitleClick?: () => void; // 点击标题的额外动作（如 Project 父项点标题展开/收起）
  expandedNoteId: number | null;
  setExpandedNoteId: (id: number | null) => void;
}) {
  const metaItems = txMetaItems(tx, { showMeta, showSource });
  return (
    <div className="tx-main">
      <div className="tx-line">
        {leadingSlot}
        <span
          className="tx-title"
          onClick={
            onTitleClick
              ? (e) => {
                  e.stopPropagation();
                  onTitleClick();
                }
              : undefined
          }
        >
          {tx.title}
        </span>
        {metaItems.length > 0 && (
          <span className="tx-meta">
            {metaItems.map((item) => {
              if (item.kind === "deadline") {
                if (onDeferDeadline && !item.overdue) {
                  return (
                    <button
                      key="deadline"
                      type="button"
                      className="tx-meta-item tx-deadline tx-deadline-defer"
                      aria-label={`${item.text}，点击推迟到明天`}
                      title="改为明天并移回未分配"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeferDeadline();
                      }}
                    >
                      <span className="tx-deadline-label" aria-hidden="true">
                        <Icon name="deadline" size={12} />
                        <span>{item.text}</span>
                      </span>
                      <span className="tx-deadline-defer-text" aria-hidden="true">
                        推迟到明天
                      </span>
                    </button>
                  );
                }
                return (
                  <span
                    key="deadline"
                    className={`tx-meta-item tx-deadline${item.overdue ? " overdue" : ""}`}
                  >
                    <Icon name={item.overdue ? "overdue" : "deadline"} size={12} />
                    <span>{item.text}</span>
                  </span>
                );
              }
              if (item.kind === "reminder") {
                return (
                  <span key="reminder" className="tx-meta-item tx-reminder">
                    <Icon name="reminder" size={12} />
                    <span>{item.text}</span>
                  </span>
                );
              }
              return (
                <span key="source" className="tx-meta-item tx-source">
                  <Icon name="source" size={12} />
                  <span>{item.text}</span>
                </span>
              );
            })}
          </span>
        )}
        {trailingSlot}
      </div>
      <Note t={tx} expandedNoteId={expandedNoteId} setExpandedNoteId={setExpandedNoteId} />
    </div>
  );
}

export interface TxRowProps {
  tx: Transaction;
  // 完整的 <li> className（已含 "tx-item" 基础类与拖拽/选中态，由各视图按自身规则组合）
  className: string;
  // 拖拽接线 + data-drag-idx + title + onClick，由各视图原样传入，确保拖拽行为零改动
  rowProps: HTMLAttributes<HTMLLIElement> & {
    "data-drag-idx": number;
    "data-parent-id"?: number;
    "data-tx-row-body"?: string;
  };
  gutter: GutterMode;
  selected?: boolean;
  onToggleSelect?: () => void;
  done?: boolean;
  doneDisabled?: boolean;
  onToggleDone?: () => void;
  showMeta?: boolean;
  showSource?: boolean;
  onDeferDeadline?: () => void;
  expandedNoteId: number | null;
  setExpandedNoteId: (id: number | null) => void;
  leadingSlot?: ReactNode;
  trailingSlot?: ReactNode;
  // 视图专属操作按钮区（加入 Next / 整理 / 编辑 / 删除 / 子排序 …），原样传入
  actions?: ReactNode;
  // 拖拽中必须传 false，避免 layout 变换干扰 hitRowUnshifted 坐标还原
  motionLayout?: "position" | false;
}

export default function TxRow({
  tx,
  className,
  rowProps,
  gutter,
  selected,
  onToggleSelect,
  done,
  doneDisabled,
  onToggleDone,
  showMeta,
  showSource,
  onDeferDeadline,
  expandedNoteId,
  setExpandedNoteId,
  leadingSlot,
  trailingSlot,
  actions,
  motionLayout = "position",
}: TxRowProps) {
  return (
    <motion.li
      className={className}
      layout={motionLayout}
      initial={ROW_INITIAL}
      animate={ROW_ANIMATE}
      exit={ROW_EXIT}
      transition={ROW_TRANSITION}
      {...(rowProps as HTMLMotionProps<"li">)}
    >
      <TxGutter
        mode={gutter}
        selected={selected}
        onToggleSelect={onToggleSelect}
        done={done}
        doneDisabled={doneDisabled}
        onToggleDone={onToggleDone}
      />
      <TxMain
        tx={tx}
        showMeta={showMeta}
        showSource={showSource}
        onDeferDeadline={onDeferDeadline}
        leadingSlot={leadingSlot}
        trailingSlot={trailingSlot}
        expandedNoteId={expandedNoteId}
        setExpandedNoteId={setExpandedNoteId}
      />
      {actions}
    </motion.li>
  );
}
