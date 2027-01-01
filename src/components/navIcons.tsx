// 1.4.0：侧栏导航图标的唯一来源（App 侧栏与 Stats「灵感去向」行共用，避免两处各画一份）。
import type { ReactNode } from "react";

export type NavIconKey =
  | "inbox"
  | "next"
  | "project"
  | "waiting"
  | "someday"
  | "habits"
  | "dates"
  | "stats";

// 侧边栏导航图标（16x16 线性，统一风格）
export const NAV_ICONS: Record<NavIconKey, ReactNode> = {
  inbox: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 7h16M4 12h16M4 17h10" />
    </svg>
  ),
  next: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  ),
  project: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M3 7a2 2 0 012-2h5l2 2h7a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
    </svg>
  ),
  waiting: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 6v6l4 2" />
      <circle cx="12" cy="12" r="9" />
    </svg>
  ),
  someday: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M12 3l2.4 5.2L20 9l-4 4 .9 5.6L12 16l-4.9 2.6L8 13 4 9l5.6-.8z" />
    </svg>
  ),
  stats: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M5 20V11M12 20V4M19 20v-6" />
    </svg>
  ),
  habits: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="M4 12a8 8 0 0114-5.3M20 4v4h-4M20 12a8 8 0 01-14 5.3M4 20v-4h4" />
    </svg>
  ),
  dates: (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="3" y="5" width="18" height="16" rx="2.5" />
      <path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17.5h4" />
    </svg>
  ),
};
