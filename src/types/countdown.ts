// 1.8.0：Dates -> Countdowns 独立实体类型（与 src-tauri/src/models.rs Countdown 1:1 对应）

export type CountdownMode = "countdown" | "countup";
export type CountdownRepeat = "none" | "monthly" | "yearly";
export type CountdownRemindDays = 0 | 1 | 3 | 7;

export const DEFAULT_COUNTDOWN_REMIND_TIME = "09:00";

export const COUNTDOWN_REMIND_OPTIONS: { value: CountdownRemindDays; label: string }[] = [
  { value: 0, label: "当天" },
  { value: 1, label: "提前 1 天" },
  { value: 3, label: "提前 3 天" },
  { value: 7, label: "提前 7 天" },
];

/** 标签配色档位（全部映射到 src/styles/index.css 既有主题变量） */
export type CountdownTagColor = "accent" | "warn" | "danger" | "evening" | "neutral";

export interface CountdownTagDef {
  id: string;
  label: string;
  color: CountdownTagColor;
  /** true 表示兜底保留项（如「其他」），可改名换色但不可删除 */
  protected?: boolean;
}

export interface Countdown {
  id: number;
  sync_id: string | null;
  title: string;
  note: string | null;
  target_date: string; // 公历 YYYY-MM-DD
  mode: CountdownMode;
  repeat_type: CountdownRepeat;
  category: string; // 标签 id（默认 birthday|exam|anniversary|other，或自定义标签 id）
  pinned: number; // 0 | 1
  order_index: number | null;
  remind_days_before: number | null; // null=不提醒；0|1|3|7=提前天数
  remind_time: string | null; // 本地 24 小时制 HH:mm
  remind_last_key: string | null; // 本周期已确认的目标发生日 YYYY-MM-DD
  created_time: string;
  updated_time: string | null;
}

export const COUNTDOWN_REPEAT_LABELS: Record<CountdownRepeat, string> = {
  none: "一次性",
  monthly: "每月",
  yearly: "每年",
};

export const COUNTDOWN_MODE_LABELS: Record<CountdownMode, string> = {
  countdown: "倒数",
  countup: "正数纪念",
};
