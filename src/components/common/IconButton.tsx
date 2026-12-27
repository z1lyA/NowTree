// 2.0：无边框线性图标按钮。
// 为什么强制 label：纯图标按钮没有可见文字，读屏与 hover 提示全靠它；
// 用必填 prop 在类型层面杜绝「忘了写 aria-label」。title 默认同 label。
import type { ButtonHTMLAttributes, ReactNode } from "react";
import Icon, { type IconName } from "./Icon";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> {
  label: string; // 必填：同时作为 aria-label 与默认 title
  icon: IconName | ReactNode; // 内置图标名，或自定义 SVG 节点
  tone?: "default" | "danger";
  active?: boolean; // 开关类按钮的按下态（同步 aria-pressed）
  size?: "sm" | "md"; // sm=24px（行尾操作），md=30px（顶栏工具）
  iconSize?: number;
}

export default function IconButton({
  label,
  icon,
  tone = "default",
  active,
  size = "md",
  iconSize,
  title,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  const cls = [
    "ui-icon-btn",
    `ui-icon-btn-${size}`,
    tone === "danger" ? "danger" : "",
    active ? "active" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button
      type={type}
      className={cls}
      aria-label={label}
      title={title ?? label}
      aria-pressed={active === undefined ? undefined : active}
      {...rest}
    >
      {typeof icon === "string" ? (
        <Icon name={icon as IconName} size={iconSize ?? (size === "sm" ? 14 : 16)} />
      ) : (
        icon
      )}
    </button>
  );
}
