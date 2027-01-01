// 2.0：全站统一的内联线性 SVG 图标集（零外部图标依赖）。
// 为什么集中：旧代码散落 Emoji（⚠ ⏱ 🔔 📅 ⬆ ⬇）与 Unicode 符号（✓ ▾ ▸ ×），
// 在 Windows 下渲染不一、无法随主题着色；这里统一 24 视口、currentColor 描边，
// 尺寸由 size 控制（元信息 12、按钮 16），颜色跟随父元素文字色。
// 侧栏导航图标仍在 navIcons.tsx（带 .nav-icon 类），两者风格一致。
import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "deadline" // 期限（时钟）
  | "reminder" // 提醒（铃铛）
  | "overdue" // 逾期（圆形感叹）
  | "warning" // 警告（三角感叹）
  | "edit"
  | "delete"
  | "add"
  | "sort"
  | "addToNext" // 加入 Next（箭头指向竖线）
  | "chevron" // 展开箭头（朝右，展开态由 CSS 旋转 90°）
  | "chevronDown"
  | "calendar"
  | "import"
  | "export"
  | "source" // 来源（分支）
  | "close"
  | "check"
  | "convert" // 批量转换（循环箭头）
  | "select" // 多选
  | "search" // 搜索
  | "pin" // 置顶
  | "tag"; // 分类标签

const PATHS: Record<IconName, ReactNode> = {
  deadline: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  reminder: (
    <>
      <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z" />
      <path d="M10 20a2 2 0 004 0" />
    </>
  ),
  overdue: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5v.01" />
    </>
  ),
  warning: (
    <>
      <path d="M12 3.5l9.5 16.5h-19z" />
      <path d="M12 10v4.5M12 17.5v.01" />
    </>
  ),
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  delete: <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />,
  add: <path d="M12 5v14M5 12h14" />,
  sort: <path d="M3 6h18M7 12h10M11 18h2" />,
  addToNext: <path d="M4 12h12M11 6l6 6-6 6M20 5v14" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  chevronDown: <path d="M6 9l6 6 6-6" />,
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  import: <path d="M12 4v11M7 10l5 5 5-5M4 20h16" />,
  export: <path d="M12 15V4M7 9l5-5 5 5M4 20h16" />,
  source: (
    <>
      <circle cx="6" cy="6" r="2" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="12" r="2" />
      <path d="M6 8v8M8 6h3a5 5 0 015 5v-1" />
    </>
  ),
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  convert: <path d="M4 9a8 8 0 0114-3l2 2M20 4v4h-4M20 15a8 8 0 01-14 3l-2-2M4 20v-4h4" />,
  select: (
    <>
      <rect x="4" y="5" width="6" height="6" rx="1.5" />
      <path d="M14 8h6M4 17l2 2 4-4M14 17h6" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </>
  ),
  pin: <path d="M9 4h6l-1 6 3 3H7l3-3-1-6zM12 13v7" />,
  tag: (
    <>
      <path d="M20.5 13.5l-7 7a2 2 0 01-2.8 0L3 12.8V4h8.8l8.7 8.7a2 2 0 010 2.8z" />
      <circle cx="8" cy="8.5" r="1.2" />
    </>
  ),
};

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  name: IconName;
  size?: number;
}

// 纯装饰图标：默认 aria-hidden，可访问名称由外层按钮的 aria-label 提供。
export default function Icon({ name, size = 16, strokeWidth = 1.8, className, ...rest }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `ui-icon ${className}` : "ui-icon"}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
