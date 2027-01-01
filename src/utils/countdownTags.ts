// 1.8.0：倒数日自定义分类标签偏好（localStorage，零额外数据库表）。
// 默认预设 4 类（生日 / 考试 / 纪念日 / 其他），其中「其他」作为兜底保护项不可删除。
// 数据库 countdowns.category 直接存标签 id；若备份导入了本地未配置的标签 id，显示层自动以中性灰原样兜底。
import { useCallback, useSyncExternalStore } from "react";
import type { CountdownTagColor, CountdownTagDef } from "../types/countdown";

const KEY = "nowtree_countdown_tags";
const CHANGE_EVENT = "nowtree:countdown-tags-changed";
const VALID_COLORS = new Set<CountdownTagColor>(["accent", "warn", "danger", "evening", "neutral"]);

export const DEFAULT_COUNTDOWN_TAGS: CountdownTagDef[] = [
  { id: "birthday", label: "生日", color: "warn" },
  { id: "exam", label: "考试", color: "danger" },
  { id: "anniversary", label: "纪念日", color: "evening" },
  { id: "other", label: "其他", color: "neutral", protected: true },
];

export const TAG_COLOR_OPTIONS: { value: CountdownTagColor; label: string }[] = [
  { value: "accent", label: "尤加利青" },
  { value: "warn", label: "暖琥珀" },
  { value: "danger", label: "柔红" },
  { value: "evening", label: "靛蓝" },
  { value: "neutral", label: "中性灰" },
];

let cachedRaw: string | null | undefined;
let cachedTags: CountdownTagDef[] = DEFAULT_COUNTDOWN_TAGS;

function sanitizeTags(raw: unknown): CountdownTagDef[] {
  if (!Array.isArray(raw)) return DEFAULT_COUNTDOWN_TAGS;
  const seen = new Set<string>();
  const out: CountdownTagDef[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Partial<CountdownTagDef>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const label = typeof obj.label === "string" ? obj.label.trim() : "";
    const color =
      typeof obj.color === "string" && VALID_COLORS.has(obj.color as CountdownTagColor)
        ? (obj.color as CountdownTagColor)
        : "neutral";
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      label: label.slice(0, 16),
      color,
      ...(id === "other" ? { protected: true } : {}),
    });
  }
  if (!seen.has("other")) {
    out.push({ id: "other", label: "其他", color: "neutral", protected: true });
  }
  return out.length > 0 ? out : DEFAULT_COUNTDOWN_TAGS;
}

export function loadCountdownTags(): CountdownTagDef[] {
  try {
    const raw = localStorage.getItem(KEY);
    // useSyncExternalStore 要求快照在未变化时保持引用稳定，避免死循环重渲染
    if (raw === cachedRaw) return cachedTags;
    cachedRaw = raw;
    cachedTags = raw ? sanitizeTags(JSON.parse(raw)) : DEFAULT_COUNTDOWN_TAGS;
    return cachedTags;
  } catch {
    return DEFAULT_COUNTDOWN_TAGS;
  }
}

export function saveCountdownTags(tags: CountdownTagDef[]): CountdownTagDef[] {
  const clean = sanitizeTags(tags);
  const serialized = JSON.stringify(clean);
  cachedRaw = serialized;
  cachedTags = clean;
  try {
    localStorage.setItem(KEY, serialized);
  } catch {
    /* 隐私模式 / 非浏览器环境静默忽略 */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }
  return clean;
}

/** 为新标签生成直观且不冲突的 id（默认沿用标签名，导出备份后无元数据也易读）。 */
export function makeTagId(label: string, existing: CountdownTagDef[]): string {
  const base = label.trim().slice(0, 32) || "tag";
  const ids = new Set(existing.map((t) => t.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

export function resolveCountdownTag(
  categoryId: string,
  tags: CountdownTagDef[],
): CountdownTagDef {
  const found = tags.find((t) => t.id === categoryId);
  if (found) return found;
  return {
    id: categoryId || "other",
    label: categoryId || "其他",
    color: "neutral",
  };
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

export function useCountdownTags(): {
  tags: CountdownTagDef[];
  setTags: (next: CountdownTagDef[]) => void;
  addTag: (label: string, color: CountdownTagColor) => CountdownTagDef | null;
  updateTag: (id: string, patch: { label?: string; color?: CountdownTagColor }) => void;
  removeTag: (id: string) => boolean;
  restoreTag: (tag: CountdownTagDef, index: number) => void;
  restoreMissingDefaults: () => number;
} {
  const tags = useSyncExternalStore(subscribe, loadCountdownTags);

  const setTags = useCallback((next: CountdownTagDef[]) => {
    saveCountdownTags(next);
  }, []);

  const addTag = useCallback((label: string, color: CountdownTagColor) => {
    const trimmed = label.trim().slice(0, 16);
    if (!trimmed) return null;
    const cur = loadCountdownTags();
    if (cur.some((t) => t.label === trimmed)) return null;
    const created: CountdownTagDef = {
      id: makeTagId(trimmed, cur),
      label: trimmed,
      color,
    };
    // 插入到「其他」兜底项之前，保持筛选条末尾稳定
    const otherIdx = cur.findIndex((t) => t.id === "other");
    const next =
      otherIdx >= 0
        ? [...cur.slice(0, otherIdx), created, ...cur.slice(otherIdx)]
        : [...cur, created];
    saveCountdownTags(next);
    return created;
  }, []);

  const updateTag = useCallback(
    (id: string, patch: { label?: string; color?: CountdownTagColor }) => {
      const cur = loadCountdownTags();
      const next = cur.map((t) => {
        if (t.id !== id) return t;
        const label = patch.label != null ? patch.label.trim().slice(0, 16) : t.label;
        return {
          ...t,
          label: label || t.label,
          color: patch.color ?? t.color,
        };
      });
      saveCountdownTags(next);
    },
    [],
  );

  const removeTag = useCallback((id: string) => {
    if (id === "other") return false;
    const cur = loadCountdownTags();
    if (!cur.some((t) => t.id === id)) return false;
    saveCountdownTags(cur.filter((t) => t.id !== id));
    return true;
  }, []);

  const restoreTag = useCallback((tag: CountdownTagDef, index: number) => {
    const cur = loadCountdownTags();
    if (cur.some((t) => t.id === tag.id)) return;
    const next = [...cur];
    const safeIdx = Math.max(0, Math.min(index, next.length));
    next.splice(safeIdx, 0, tag);
    saveCountdownTags(next);
  }, []);

  /** 仅补回缺失的默认预设标签，不覆盖用户已自定义或改名的标签。 */
  const restoreMissingDefaults = useCallback(() => {
    const cur = loadCountdownTags();
    const existingIds = new Set(cur.map((t) => t.id));
    const missing = DEFAULT_COUNTDOWN_TAGS.filter((d) => !existingIds.has(d.id));
    if (missing.length === 0) return 0;
    const otherIdx = cur.findIndex((t) => t.id === "other");
    const next =
      otherIdx >= 0
        ? [...cur.slice(0, otherIdx), ...missing, ...cur.slice(otherIdx)]
        : [...cur, ...missing];
    saveCountdownTags(next);
    return missing.length;
  }, []);

  return { tags, setTags, addTag, updateTag, removeTag, restoreTag, restoreMissingDefaults };
}
