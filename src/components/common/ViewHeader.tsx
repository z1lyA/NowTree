// 2.0：统一单行顶栏——左侧标题 + 等宽计数徽标，右侧工具槽 + 可选「＋ 新建」主按钮。
// 替代各视图自写的 header + 大段副标题 + 第二行工具栏。
import type { ReactNode } from "react";
import Icon from "./Icon";

export interface ViewHeaderProps {
  title: string;
  count?: number; // 不传则不显示计数徽标
  children?: ReactNode; // 右侧工具槽（IconButton / ListToolbar 等）
  onCreate?: () => void; // 传入才显示「新建」主按钮
  createLabel?: string;
  className?: string;
}

export default function ViewHeader({
  title,
  count,
  children,
  onCreate,
  createLabel = "新建",
  className,
}: ViewHeaderProps) {
  return (
    <header className={className ? `view-header ui-view-header ${className}` : "view-header ui-view-header"}>
      <div className="ui-view-header-left">
        <h2>{title}</h2>
        {count != null && <span className="count-badge">{count}</span>}
      </div>
      {(children || onCreate) && (
        <div className="ui-view-header-tools">
          {children}
          {onCreate && (
            <button type="button" className="btn-primary ui-create-btn" onClick={onCreate}>
              <Icon name="add" size={14} strokeWidth={2.2} />
              {createLabel}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
