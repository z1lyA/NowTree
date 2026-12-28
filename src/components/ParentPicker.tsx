// 2.0：父事务选择器（按需折叠 + 限高 3 行标签云浮层）。
//   - 独立项目态仅占一行轻提示 + 「归入已有项目 ▾」，消除常驻宽下拉框冗余；
//   - 展开后多列标签云平铺扫视，最多 3 行（max-height: 92px），超出可滚动，不推高弹窗；
//   - 候选超过 6 项时自动出现紧凑搜索框；Esc 在捕获阶段仅收起浮层，不误关外层弹窗。
import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./common/Icon";

export interface ParentOption {
  id: number;
  title: string;
}

interface ParentPickerProps {
  options: ParentOption[];
  value: number | null;
  onChange: (id: number | null) => void;
  // 若当前编辑的项目本身已有子任务，直接展示只读提示，避免用户点保存才被 toast 拦截
  disabledReason?: string;
}

const SEARCH_THRESHOLD = 6;

export default function ParentPicker({
  options,
  value,
  onChange,
  disabledReason,
}: ParentPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => (value == null ? null : options.find((o) => o.id === value) ?? null),
    [options, value],
  );

  const showSearch = options.length > SEARCH_THRESHOLD;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.title.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    if (showSearch) {
      requestAnimationFrame(() => searchRef.current?.focus());
    }
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (wrapRef.current && target && !wrapRef.current.contains(target)) {
        setOpen(false);
        setQuery("");
      }
    };
    // 捕获阶段拦截 Esc，避免同时关闭外层 EditModal
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, showSearch]);

  function close() {
    setOpen(false);
    setQuery("");
  }

  function pick(id: number | null) {
    onChange(id);
    close();
  }

  if (disabledReason) {
    return (
      <div className="parent-picker">
        <div className="parent-picker-bar parent-picker-bar--filled">
          <span className="muted">{disabledReason}</span>
        </div>
      </div>
    );
  }

  if (options.length === 0 && !selected) {
    return (
      <div className="parent-picker">
        <div className="parent-picker-bar">
          <span className="muted">作为独立项目（暂无可归入的项目）</span>
        </div>
      </div>
    );
  }

  return (
    <div ref={wrapRef} className="parent-picker">
      {selected ? (
        <div className="parent-picker-bar parent-picker-bar--filled">
          <span className="parent-picker-current">
            <span className="muted">所属项目</span>
            <span className="parent-picker-name" title={selected.title}>
              {selected.title}
            </span>
          </span>
          <span className="parent-picker-actions">
            <button
              type="button"
              className="parent-picker-link"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              更换
            </button>
            <button
              type="button"
              className="parent-picker-ghost"
              onClick={() => pick(null)}
            >
              移出
            </button>
          </span>
        </div>
      ) : (
        <div className="parent-picker-bar">
          <span className="muted">作为独立项目</span>
          <button
            type="button"
            className="parent-picker-link"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span>归入已有项目</span>
            <Icon
              name="chevronDown"
              size={14}
              className={`parent-picker-chevron${open ? " open" : ""}`}
            />
          </button>
        </div>
      )}

      {open && (
        <div className="parent-picker-pop" role="dialog" aria-label="选择父事务">
          {showSearch && (
            <div className="parent-picker-search-wrap">
              <Icon name="search" size={14} className="parent-picker-search-icon" />
              <input
                ref={searchRef}
                type="text"
                className="parent-picker-search"
                placeholder="筛选项目…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (filtered.length > 0) pick(filtered[0].id);
                  }
                }}
              />
            </div>
          )}

          <div className="parent-picker-chips" role="listbox" aria-label="父事务候选">
            {!query.trim() && (
              <button
                type="button"
                role="option"
                aria-selected={value === null}
                className={`parent-chip${value === null ? " on" : ""}`}
                onClick={() => pick(null)}
              >
                独立项目
              </button>
            )}
            {filtered.map((o) => {
              const active = value === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`parent-chip${active ? " on" : ""}`}
                  title={o.title}
                  onClick={() => pick(o.id)}
                >
                  {o.title}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <span className="parent-picker-empty muted">没有匹配的项目</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
