// 1.8.0：Dates -> Countdowns 主面板（分类筛选 + 自定义标签管理与删除撤销 + 点击卡片切换 年/月/周/天 + 左上角编辑入口 + 周期细进度条 + Portal 居中拖拽浮层 + 物理删除 5 秒撤销）。
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useCountdownStore } from "../store/useCountdownStore";
import { useTxStore } from "../store/useTxStore";
import {
  availableUnitModes,
  defaultUnitMode,
  describeCountdown,
  formatDisplayParts,
  formatRemindBadgeLabel,
  type CountdownUnitMode,
} from "../services/countdownService";
import { resolveCountdownTag, useCountdownTags } from "../utils/countdownTags";
import { useCountdownUnits } from "../utils/countdownUnits";
import { useCardDrag, type DragGroupKey } from "../hooks/useCardDrag";
import { ROW_ANIMATE, ROW_EXIT, ROW_INITIAL, ROW_TRANSITION } from "../utils/motion";
import {
  COUNTDOWN_REPEAT_LABELS,
  type Countdown,
  type CountdownTagDef,
} from "../types/countdown";
import CountdownFormModal from "./CountdownFormModal";
import CountdownTagModal from "./CountdownTagModal";
import EmptyState from "./common/EmptyState";
import Icon from "./common/Icon";
import { showToast } from "../toast";

interface CountdownsPanelProps {
  createSeq: number;
}

const UNIT_MODE_NAMES: Record<CountdownUnitMode, string> = {
  ymd: "年·月·周·天",
  months: "月·天",
  weeks: "周·天",
  days: "纯天数",
};

export default function CountdownsPanel({ createSeq }: CountdownsPanelProps) {
  const items = useCountdownStore((s) => s.items);
  const loaded = useCountdownStore((s) => s.loaded);
  const loadCountdowns = useCountdownStore((s) => s.loadCountdowns);
  const togglePin = useCountdownStore((s) => s.togglePin);
  const deleteCountdown = useCountdownStore((s) => s.deleteCountdown);
  const restoreCountdown = useCountdownStore((s) => s.restoreCountdown);
  const reorderGroup = useCountdownStore((s) => s.reorderGroup);
  const reassignCategory = useCountdownStore((s) => s.reassignCategory);
  const restoreCategoryForIds = useCountdownStore((s) => s.restoreCategoryForIds);
  const todayKey = useTxStore((s) => s.todayKey);

  const { tags, addTag, updateTag, removeTag, restoreTag, restoreMissingDefaults } =
    useCountdownTags();
  const { units, setUnit } = useCountdownUnits();
  const [filterCat, setFilterCat] = useState<string>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Countdown | null>(null);
  const [tagMgrOpen, setTagMgrOpen] = useState(false);

  const { dragId, dragGroup, previewIds, dragPos, startDrag, consumeSuppressedClick } = useCardDrag();

  useEffect(() => {
    if (!loaded) void loadCountdowns();
  }, [loaded, loadCountdowns]);

  useEffect(() => {
    if (createSeq <= 0) return;
    setEditing(null);
    setFormOpen(true);
  }, [createSeq]);

  useEffect(() => {
    const h = () => {
      setEditing(null);
      setFormOpen(true);
    };
    window.addEventListener("nowtree:quick-add", h);
    return () => window.removeEventListener("nowtree:quick-add", h);
  }, []);

  const filterTags = useMemo<CountdownTagDef[]>(() => {
    const known = new Set(tags.map((t) => t.id));
    const extras: CountdownTagDef[] = [];
    for (const it of items) {
      if (!known.has(it.category)) {
        known.add(it.category);
        extras.push({ id: it.category, label: it.category, color: "neutral" });
      }
    }
    return [...tags, ...extras];
  }, [tags, items]);

  const counts = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = { all: items.length };
    for (const it of items) {
      map[it.category] = (map[it.category] ?? 0) + 1;
    }
    return map;
  }, [items]);

  useEffect(() => {
    if (filterCat !== "all" && !filterTags.some((t) => t.id === filterCat)) {
      setFilterCat("all");
    }
  }, [filterCat, filterTags]);

  const visibleItems = useMemo(
    () => (filterCat === "all" ? items : items.filter((x) => x.category === filterCat)),
    [items, filterCat],
  );
  const pinnedItems = useMemo(() => visibleItems.filter((x) => Boolean(x.pinned)), [visibleItems]);
  const normalItems = useMemo(() => visibleItems.filter((x) => !x.pinned), [visibleItems]);

  const handleDelete = useCallback(
    async (item: Countdown) => {
      const removed = await deleteCountdown(item.id);
      if (!removed) return;
      showToast(`已删除「${removed.title}」`, {
        label: "撤销",
        onClick: () => {
          void (async () => {
            try {
              await restoreCountdown(removed);
              showToast("已恢复");
            } catch {
              showToast("撤销失败，请稍后重试");
            }
          })();
        },
      });
    },
    [deleteCountdown, restoreCountdown],
  );

  const handleRemoveTag = useCallback(
    async (id: string) => {
      const tagIndex = tags.findIndex((t) => t.id === id);
      const tag = tagIndex >= 0 ? tags[tagIndex] : null;
      if (!tag || tag.protected) return;
      const affectedIds = items.filter((x) => x.category === id).map((x) => x.id);
      const ok = removeTag(id);
      if (!ok) return;
      if (affectedIds.length > 0) {
        await reassignCategory(id, "other");
      }
      if (filterCat === id) setFilterCat("all");

      const msg =
        affectedIds.length > 0
          ? `已删除标签「${tag.label}」，${affectedIds.length} 条倒数日已归入「其他」`
          : `已删除标签「${tag.label}」`;
      showToast(msg, {
        label: "撤销",
        onClick: () => {
          void (async () => {
            restoreTag(tag, tagIndex);
            if (affectedIds.length > 0) {
              await restoreCategoryForIds(affectedIds, tag.id);
            }
            showToast(`已恢复标签「${tag.label}」`);
          })();
        },
      });
    },
    [tags, items, removeTag, reassignCategory, restoreTag, restoreCategoryForIds, filterCat],
  );

  const handleRestoreDefaults = useCallback(() => {
    const added = restoreMissingDefaults();
    showToast(added > 0 ? `已补回 ${added} 个默认标签` : "默认标签均已存在");
  }, [restoreMissingDefaults]);

  const handleCommitReorder = useCallback(
    (group: DragGroupKey, nextOrderIds: number[]) => {
      void reorderGroup(group === "pinned", nextOrderIds);
    },
    [reorderGroup],
  );

  const dragItem = useMemo(
    () => (dragId != null ? items.find((x) => x.id === dragId) ?? null : null),
    [dragId, items],
  );
  const dragDisplay = useMemo(
    () => (dragItem ? describeCountdown(dragItem, todayKey) : null),
    [dragItem, todayKey],
  );

  const renderCard = (item: Countdown, group: DragGroupKey, groupIds: number[]) => {
    const display = describeCountdown(item, todayKey);
    const tag = resolveCountdownTag(item.category, filterTags);
    const isDropSlot = dragId === item.id && dragGroup === group;
    const stateCls =
      display.kind === "today"
        ? " is-today"
        : display.kind === "overdue"
          ? " is-overdue"
          : display.kind === "elapsed"
            ? " is-countup"
            : "";

    const modes = availableUnitModes(display.days, display.span);
    const savedMode = units[String(item.id)];
    const activeMode: CountdownUnitMode =
      savedMode && modes.includes(savedMode) ? savedMode : defaultUnitMode(display.days);
    const canCycleUnit = display.kind !== "today" && modes.length > 1;
    const parts = formatDisplayParts(display, activeMode);
    const compactCls = parts.length >= 3 ? " is-compact" : parts.length === 2 ? " is-medium" : "";
    const nextMode = modes[(modes.indexOf(activeMode) + 1) % modes.length];

    const cycleUnit = () => {
      if (!canCycleUnit) return;
      setUnit(item.id, nextMode);
    };

    const pct =
      display.cycleProgress != null ? Math.round(display.cycleProgress * 100) : null;

    return (
      <motion.article
        key={item.id}
        layout="position"
        initial={ROW_INITIAL}
        animate={ROW_ANIMATE}
        exit={ROW_EXIT}
        transition={ROW_TRANSITION}
        data-countdown-id={item.id}
        data-drag-group={group}
        tabIndex={canCycleUnit ? 0 : undefined}
        aria-label={
          canCycleUnit
            ? `${item.title}，${display.headline}，点击切换为${UNIT_MODE_NAMES[nextMode]}`
            : `${item.title}，${display.headline}`
        }
        title={canCycleUnit && !isDropSlot ? `点击卡片切换为「${UNIT_MODE_NAMES[nextMode]}」` : undefined}
        className={`cd-card cd-card--${tag.color}${canCycleUnit ? " is-cycleable" : ""}${stateCls}${isDropSlot ? " is-drop-slot" : ""}`}
        onPointerDown={(e) => startDrag(e, item.id, group, groupIds, handleCommitReorder)}
        onClick={() => {
          if (consumeSuppressedClick()) return;
          cycleUnit();
        }}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget || !canCycleUnit) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            cycleUnit();
          }
        }}
      >
        <div className="cd-card-inner">
          <div className="cd-card-top">
            <div className="cd-card-top-left">
              <button
                type="button"
                data-no-drag
                className="ui-icon-btn cd-card-act cd-card-edit"
                title="编辑"
                aria-label={`编辑 ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setEditing(item);
                  setFormOpen(true);
                }}
              >
                <Icon name="edit" size={14} />
              </button>
              <span className="cd-card-title" title={item.title}>
                {item.title}
              </span>
            </div>
            <div className="cd-card-actions" data-no-drag>
              <button
                type="button"
                className={`ui-icon-btn cd-card-act${item.pinned ? " is-pinned" : ""}`}
                title={item.pinned ? "取消置顶" : "置顶"}
                aria-label={item.pinned ? `取消置顶 ${item.title}` : `置顶 ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void togglePin(item.id);
                }}
              >
                <Icon name="pin" size={14} className={item.pinned ? "is-filled" : undefined} />
              </button>
              <button
                type="button"
                className="ui-icon-btn danger cd-card-act"
                title="删除（5 秒内可撤销）"
                aria-label={`删除 ${item.title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDelete(item);
                }}
              >
                <Icon name="delete" size={14} />
              </button>
            </div>
          </div>

          <div className="cd-card-mid num">
            {display.kind === "today" ? (
              <span className="cd-hero-today">{display.headline}</span>
            ) : (
              <span className={`cd-hero-static${compactCls}`}>
                {display.prefix && <span className="cd-hero-unit">{display.prefix}</span>}
                <span className="cd-hero-parts">
                  {parts.map((p, idx) => (
                    <span key={`${p.unit}-${idx}`} className="cd-hero-part">
                      <span className={`cd-hero-num${stateCls}`}>{p.value}</span>
                      <span className="cd-hero-unit">{p.unit}</span>
                    </span>
                  ))}
                </span>
                {display.kind === "future" && <span className="cd-hero-unit">后开始</span>}
              </span>
            )}
          </div>

          {item.note && (
            <p className="cd-card-note" title={item.note}>
              {item.note}
            </p>
          )}

          {item.remind_days_before != null && item.remind_time && (
            <div className="cd-card-remind num">
              <span
                className={`cd-remind-pill cd-remind-pill--${tag.color}`}
                title={`提前提醒：${formatRemindBadgeLabel(item.remind_days_before, item.remind_time)}`}
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {formatRemindBadgeLabel(item.remind_days_before, item.remind_time)}
              </span>
            </div>
          )}

          <div className="cd-card-foot num">
            <span className="cd-card-meta">
              <span className={`cd-tag cd-tag--${tag.color}`}>{tag.label}</span>
              <span className="cd-repeat">{COUNTDOWN_REPEAT_LABELS[item.repeat_type]}</span>
            </span>
            <span className="cd-date">{display.dateLabel}</span>
          </div>

          {pct != null && (
            <div
              className="cd-progress-bar"
              title={`本周期已过 ${pct}%`}
              aria-hidden="true"
            >
              <div
                className={`cd-progress-fill cd-progress-fill--${tag.color}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}
        </div>
      </motion.article>
    );
  };

  const pinnedIds = pinnedItems.map((x) => x.id);
  const normalIds = normalItems.map((x) => x.id);

  const orderedPinned = useMemo(() => {
    if (dragGroup !== "pinned" || !previewIds) return pinnedItems;
    const byId = new Map(pinnedItems.map((x) => [x.id, x]));
    return previewIds.map((id) => byId.get(id)).filter((x): x is Countdown => x != null);
  }, [dragGroup, previewIds, pinnedItems]);

  const orderedNormal = useMemo(() => {
    if (dragGroup !== "normal" || !previewIds) return normalItems;
    const byId = new Map(normalItems.map((x) => [x.id, x]));
    return previewIds.map((id) => byId.get(id)).filter((x): x is Countdown => x != null);
  }, [dragGroup, previewIds, normalItems]);

  return (
    <div className="cd-panel">
      <div className="cd-filter-bar">
        <div className="cd-filters" role="tablist" aria-label="倒数日分类筛选">
          <button
            type="button"
            role="tab"
            aria-selected={filterCat === "all"}
            className={`cd-filter-pill${filterCat === "all" ? " on" : ""}`}
            onClick={() => setFilterCat("all")}
          >
            <span>全部</span>
            <span className="cd-filter-cnt num">{counts.all ?? 0}</span>
          </button>
          {filterTags.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={filterCat === t.id}
              className={`cd-filter-pill${filterCat === t.id ? " on" : ""}`}
              onClick={() => setFilterCat(t.id)}
            >
              <span>{t.label}</span>
              <span className="cd-filter-cnt num">{counts[t.id] ?? 0}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-ghost cd-tag-mgr-btn"
          onClick={() => setTagMgrOpen(true)}
          title="新增、改名、换色或删除分类标签"
        >
          <Icon name="tag" size={14} />
          <span>管理标签</span>
        </button>
      </div>

      {visibleItems.length === 0 ? (
        <EmptyState>{filterCat === "all" ? "暂无倒数日，点右上角「新建」添加一个重要日子" : "当前分类暂无倒数日"}</EmptyState>
      ) : (
        <div className="cd-groups">
          {pinnedItems.length > 0 && (
            <section className="cd-group" aria-label="已置顶">
              <div className="cd-group-title num">
                <Icon name="pin" size={12} />
                <span>已置顶 · {pinnedItems.length}</span>
              </div>
              <div className="cd-grid">
                <AnimatePresence initial={false}>
                  {orderedPinned.map((it) => renderCard(it, "pinned", pinnedIds))}
                </AnimatePresence>
              </div>
            </section>
          )}
          {normalItems.length > 0 && (
            <section className="cd-group" aria-label="其余日子">
              {pinnedItems.length > 0 && (
                <div className="cd-group-title num">
                  <span>其余日子 · {normalItems.length}</span>
                </div>
              )}
              <div className="cd-grid">
                <AnimatePresence initial={false}>
                  {orderedNormal.map((it) => renderCard(it, "normal", normalIds))}
                </AnimatePresence>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 通过 Portal 挂到 body，避免 .main-shell 的 backdrop-filter 变成 fixed 包含块导致光标偏移（同 DragGhost.tsx） */}
      {dragItem &&
        dragDisplay &&
        dragPos &&
        createPortal(
          <div
            className="cd-drag-ghost"
            style={{ left: dragPos.x, top: dragPos.y }}
            aria-hidden="true"
          >
            <span className="cd-drag-ghost-title">{dragItem.title}</span>
            <span className="cd-drag-ghost-meta num">{dragDisplay.headline}</span>
          </div>,
          document.body,
        )}

      <AnimatePresence>
        {formOpen && (
          <CountdownFormModal
            key={editing ? `cd-edit-${editing.id}` : "cd-new"}
            item={editing ?? undefined}
            tags={tags}
            todayKey={todayKey}
            defaultCategory={filterCat}
            onClose={() => {
              setFormOpen(false);
              setEditing(null);
            }}
          />
        )}
        {tagMgrOpen && (
          <CountdownTagModal
            key="cd-tags"
            tags={tags}
            counts={counts}
            onAdd={addTag}
            onUpdate={updateTag}
            onRemove={handleRemoveTag}
            onRestoreDefaults={handleRestoreDefaults}
            onClose={() => setTagMgrOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
