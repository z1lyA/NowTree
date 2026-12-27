// 0.1.20 / 2.0：共享事务条组件。
// 2.0 改为扁平细分隔线清单 + 双行信息层级（第 1 行标题+行尾操作，第 2 行裸排 .tx-meta 线性图标）
// + 常规行主体可单击/Enter 编辑（data-tx-row-body，避开全局 Enter 快速新建）。
import type { Transaction } from "../types/transaction";
import { txMetaItems } from "../services/txMeta";
import { playCheckSound } from "../utils/checkSound";
import Icon from "./common/Icon";
import Note from "./Note";
import type { HTMLAttributes, ReactNode } from "react";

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
        <label
          className="done-box"
          title={doneDisabled ? "已完成（请使用撤销条撤回）" : "标记完成"}
          onClick={(e) => e.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={done}
            disabled={doneDisabled}
            onChange={(e) => {
              if (doneDisabled) return;
              // 仅「勾上」时播放音效；取消勾选保持静默。
              if (e.target.checked) playCheckSound();
              onToggleDone?.();
            }}
          />
        </label>
      )}
    </div>
  );
}

export function TxMain({
  tx,
  showMeta = true,
  showSource = false,
  leadingSlot,
  trailingSlot,
  onTitleClick,
  expandedNoteId,
  setExpandedNoteId,
}: {
  tx: Transaction;
  showMeta?: boolean; // 是否渲染截止 / 提醒（Inbox 行传 false）
  showSource?: boolean; // 是否渲染「来源」标签（next_action / Next 视图传 true）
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
  expandedNoteId: number | null;
  setExpandedNoteId: (id: number | null) => void;
  leadingSlot?: ReactNode;
  trailingSlot?: ReactNode;
  // 视图专属操作按钮区（加入 Next / 整理 / 编辑 / 删除 / 子排序 …），原样传入
  actions?: ReactNode;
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
  expandedNoteId,
  setExpandedNoteId,
  leadingSlot,
  trailingSlot,
  actions,
}: TxRowProps) {
  return (
    <li className={className} {...rowProps}>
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
        leadingSlot={leadingSlot}
        trailingSlot={trailingSlot}
        expandedNoteId={expandedNoteId}
        setExpandedNoteId={setExpandedNoteId}
      />
      {actions}
    </li>
  );
}
