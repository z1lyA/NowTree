// Project 树状视图：把 Project 渲染成树。
// - 顶层：category=project 且 parent_id=null 的项目；
// - 嵌套子事务（parent_id=项目 id）；
// - 子事务可「加入 Next / 移出 Next」；
// - 项目与子事务都带「完成」勾选框，勾选后划线虚化、不消失（与全局 Next 同步，同一条记录）。
// - 完成后再显示「删除/归档」按钮，快捷删除。
// 0.1.10：新增「多选」模式（批量删除 / 批量移动到其他三类）、列表排序工具栏。
// 0.1.11：排序改为「一次性整理」按钮；多选与排序并入同一紧凑工具栏。
// 0.1.16：
//   - 子事务可收起：默认收起，点击父标题/箭头切换展开或收起；
//   - 所有备注默认一行收起，点击展开，点其它地方自动收起；
//   - Project 子事务编辑隐藏「类型」选项；
//   - 「加子步骤」改为「批量添加子事项」（连续弹窗，逐个生成子事项直至退出）；
//   - 布局修复：父事务行右侧工具栏不再挤压子列表，子列表可拉到最右边。
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTxStore } from "../store/useTxStore";
import { ROW_ANIMATE, ROW_EXIT, ROW_INITIAL, ROW_TRANSITION, UI_EASE } from "../utils/motion";
import type { Transaction } from "../types/transaction";
import { byOrder, byPriority, byTime, CAT_MAP } from "../types/transaction";
import EditModal from "./EditModal";
import AddModal from "./AddModal";
import { useListDrag } from "../hooks/useListDrag";
import { showToast } from "../toast";
import { useNoteExpand } from "../hooks/useNoteExpand";
import { useSelection } from "../hooks/useSelection";
import TxRow, { TxGutter, TxMain } from "./TxRow";
import DragGhost from "./DragGhost";
import ListToolbar from "./ListToolbar";
import NextToggleButton from "./NextToggleButton";
import DeleteSubtreeModal from "./DeleteSubtreeModal";
import ViewHeader from "./common/ViewHeader";
import Icon from "./common/Icon";
import IconButton from "./common/IconButton";
import EmptyState from "./common/EmptyState";
import BatchBar from "./common/BatchBar";
import { useListActions } from "../hooks/useListActions";
import {
  childrenOf as svcChildrenOf,
  partitionProjectChildren,
  parentDoneRatioOf,
  collectSubtreeIds,
  collectCompletedProjectArchiveIds,
  mergeSnapshotsForRestore,
  nextTogglePatch,
} from "../services/transactionService";

// 各视图共用的常量（CATEGORIES / CAT_MAP）已收敛到 types/transaction.ts（0.1.20）。

export default function ProjectListView() {
  const { active, loading, error, loadActive, addChild, updateTx, toggleComplete, deleteTx, reorder, restoreSnapshots } =
    useTxStore();
  const [editing, setEditing] = useState<Transaction | null>(null);
  // 0.1.16：子事务编辑隐藏「类型」——记录当前编辑项是否为子事务
  const [editingChild, setEditingChild] = useState(false);
  // 2.0：行内快速添加子事项（取代弹出全字段 AddChildModal，点行编辑补属性）
  const [inlineAddFor, setInlineAddFor] = useState<number | null>(null);
  const [inlineDraft, setInlineDraft] = useState("");
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const inlineSubmittingRef = useRef(false);
  // 1.1.11：带子树 Project 删除确认目标（单条或批量删除共用）
  const [pendingDelete, setPendingDelete] = useState<
    | { kind: "single"; tx: Transaction; count: number }
    | { kind: "batch"; count: number }
    | null
  >(null);
  const [adding, setAdding] = useState(false);
  // 0.1.13：每个父事务可单独对其子事务排序；childSortFor 记录当前展开子排序菜单的父事务 id
  const [childSortFor, setChildSortFor] = useState<number | null>(null);
  // 0.1.16：子事务折叠——记录已展开的父事务 id（默认空 = 全部收起）
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  // 1.7.2：已完成子事务收纳——记录已展开「已完成 N 项」的父事务 id（默认空 = 全部收起，仅存内存态）
  const [expandedCompleted, setExpandedCompleted] = useState<Set<number>>(new Set());
  const childSortRef = useRef<HTMLDivElement>(null);
  const { dragId, overIdx, overHalf, dragPos, startDrag, consumeJustDragged } = useListDrag();
  // 0.1.16：备注展开/收起（全局落在外自动收起）
  const { expandedNoteId, setExpandedNoteId, containerRef } = useNoteExpand();

  useEffect(() => {
    if (active.length === 0) loadActive();
  }, [active.length, loadActive]);

  // 监听全局「快速新增」事件（App 在按 Enter 时派发）
  useEffect(() => {
    const h = () => setAdding(true);
    window.addEventListener("nowtree:quick-add", h);
    return () => window.removeEventListener("nowtree:quick-add", h);
  }, []);

  // 2.0：开启行内添加后自动聚焦输入框
  useEffect(() => {
    if (inlineAddFor != null) {
      inlineInputRef.current?.focus();
    }
  }, [inlineAddFor]);

  function openInlineAdd(parentId: number) {
    setExpanded((prev) => {
      if (prev.has(parentId)) return prev;
      const n = new Set(prev);
      n.add(parentId);
      return n;
    });
    setInlineDraft("");
    setInlineAddFor(parentId);
  }

  async function submitInlineAdd(parentId: number) {
    const title = inlineDraft.trim();
    if (!title) {
      setInlineAddFor(null);
      return;
    }
    if (inlineSubmittingRef.current) return;
    inlineSubmittingRef.current = true;
    try {
      await addChild(parentId, { title, priority: 1, deadline_type: "none" });
      setInlineDraft("");
      inlineInputRef.current?.focus();
    } finally {
      inlineSubmittingRef.current = false;
    }
  }

  async function handleInlinePaste(parentId: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!/\r?\n/.test(text)) return;
    e.preventDefault();
    const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length === 0) return;
    if (inlineSubmittingRef.current) return;
    inlineSubmittingRef.current = true;
    try {
      for (const title of lines) {
        await addChild(parentId, { title, priority: 1, deadline_type: "none" });
      }
      setInlineDraft("");
      showToast(`已添加 ${lines.length} 条子事项`);
      inlineInputRef.current?.focus();
    } finally {
      inlineSubmittingRef.current = false;
    }
  }

  // 点击外部关闭子排序下拉
  useEffect(() => {
    if (childSortFor === null) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (childSortRef.current && !childSortRef.current.contains(target))
        setChildSortFor(null);
    };
    document.addEventListener("pointerdown", onClick);
    return () => document.removeEventListener("pointerdown", onClick);
  }, [childSortFor]);

  const projects = active.filter(
    (t) => t.category === "project" && t.parent_id === null,
  );
  const projectsOrdered = useMemo(() => [...projects].sort(byOrder), [projects]);

  // 0.1.20：选择状态收敛到 useSelection hook（操作对象含父事务及其子事务）；
  // 1.7.2：排除仍收起在「已完成 N 项」分组内的已完成子项，避免全选误操作不可见记录。
  const allProjectItems = useMemo(
    () => [
      ...projectsOrdered,
      ...projectsOrdered.flatMap((p) => {
        const showCompleted = expanded.has(p.id) && expandedCompleted.has(p.id);
        return active.filter(
          (t) => t.parent_id === p.id && (t.status !== "completed" || showCompleted),
        );
      }),
    ],
    [projectsOrdered, active, expanded, expandedCompleted],
  );
  const {
    selMode,
    setSelMode,
    selected,
    setSelected,
    toggleSel,
    toggleSelMode,
    selectAll,
    clearSel,
  } = useSelection({ items: allProjectItems });

  // 2.0：按 Esc 退出按需多选态
  useEffect(() => {
    if (!selMode) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".modal-overlay")) {
        setSelected(new Set());
        setSelMode(false);
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [selMode, setSelected, setSelMode]);

  async function applySort(mode: "priority" | "time" | "completion") {
    const sorted = [...projects].sort((a, b) => {
      if (mode === "priority") return byPriority(a, b);
      if (mode === "completion") {
        // 父事务按「完成度」排序：已完成子事务占比，低的在前；无子父事务按其自身 status
        const da = parentDoneRatio(a);
        const db = parentDoneRatio(b);
        if (da !== db) return da - db;
        return byOrder(a, b);
      }
      return byTime(a, b);
    });
    await reorder(sorted.map((t) => t.id));
  }

  // 父事务完成度：路由到 transactionService.parentDoneRatioOf（单一真相源，C6）。
  const parentDoneRatio = (p: Transaction) => parentDoneRatioOf(p, active);

  // 0.1.13：对某个父事务的子事务单独排序（按优先度 / 时间），复用 reorder 写回 order_index
  // 1.7.2：已完成子项已自动收纳到末尾独立分组，不再提供「按完成情况」排序
  async function sortChildren(pid: number, mode: "priority" | "time") {
    const kids = childrenOf(pid);
    if (kids.length <= 1) {
      setChildSortFor(null);
      return;
    }
    const comparator = mode === "priority" ? byPriority : byTime;
    const sorted = [...kids].sort(comparator);
    await reorder(sorted.map((k) => k.id));
    setChildSortFor(null);
  }

  // 子事务集合：路由到 transactionService.childrenOf（单一真相源，C6）。
  const childrenOf = (pid: number) => svcChildrenOf(active, pid);

  // 0.1.16：切换某个父事务的子列表展开/收起
  function toggleExpand(id: number) {
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  // 1.7.2：切换某个父事务下「已完成 N 项」分组的展开/收起（纯界面内存态）
  function toggleCompletedExpand(id: number) {
    setExpandedCompleted((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function toggleSelModeLocal() {
    toggleSelMode();
  }

  // 0.1.13：一键清理——清理所有已完成（含子事务）。
  // 1.1.6：去掉二次确认，点了就删，删除结果在底部 toast 里给「撤销」。
  // 工具栏动作（含清理/批量删除/移动）统一收口到 useListActions（0.1.20 B3）；
  // Project 的差异点（含子事务的 id 来源、含子的父事务移动拦截）以回调注入。
  const listActions = useListActions({
    selected,
    setSelected,
    selMode,
    setSelMode,
    // 1.1.11：Project 归档只归档「整体已完成」的顶层 Project 及其全部子任务（不单独归档零散子任务）。
    getCompletedIds: () => collectCompletedProjectArchiveIds(active, projectsOrdered),
    deleteSelected: async (ids) => {
      const groups: Transaction[][] = [];
      for (const id of ids) groups.push(await deleteTx(id));
      return mergeSnapshotsForRestore(groups);
    },
    filterMovable: (ids) => {
      const movable: number[] = [];
      const blocked: number[] = [];
      for (const id of ids) {
        const tx = active.find((t) => t.id === id);
        if (tx?.status === "completed") blocked.push(id);
        else movable.push(id);
      }
      return { movable, blocked };
    },
    onMoved: (blocked) => {
      if (blocked.length > 0) {
        showToast(`已完成事务无法移动（已跳过 ${blocked.length} 项）`);
      }
    },
  });
  const { cleanCompleted, batchDelete, moveTo, cleanCount } = listActions;

  function childCatTarget(id: number, cat: string) {
    if (cat === "inbox") return;
    const c = CAT_MAP[cat];
    if (!c) return;
    updateTx(id, { category: c, clear_parent: true });
  }
  // 1.1.11（Q6）：含子树 Project 拖到其它类别导航时直接拦截。
  async function parentCatTarget(id: number, cat: string) {
    if (cat === "inbox" || cat === "project") return;
    const c = CAT_MAP[cat];
    if (!c) return;
    const kids = childrenOf(id);
    if (kids.length > 0) {
      showToast("该项目下还有子任务，请先处理后再移动");
      return;
    }
    updateTx(id, { category: c, clear_parent: true, time_slot: "none" });
  }
  function childReparent(id: number, parentId: number) {
    updateTx(id, { parent_id: parentId });
  }

  const dragTx = dragId != null ? active.find((t) => t.id === dragId) ?? null : null;

  const executeSingleDelete = useCallback(
    async (id: number) => {
      const removed = await deleteTx(id);
      if (removed.length === 0) return;
      showToast("已删除", {
        label: "撤销",
        onClick: () => {
          void (async () => {
            try {
              await restoreSnapshots(removed);
              showToast("已恢复");
            } catch {
              showToast("撤销失败，请稍后重试");
            }
          })();
        },
      });
    },
    [deleteTx, restoreSnapshots],
  );

  // 1.1.11：单条删除统一分级（行内按钮 & 拖垃圾桶共用）——有子树弹确认框，无子树直删 + 撤销条。
  const requestSingleDelete = useCallback(
    (id: number) => {
      const tx = active.find((t) => t.id === id);
      if (!tx) return;
      const count = collectSubtreeIds(active, id).length;
      if (count > 0) {
        setPendingDelete({ kind: "single", tx, count });
        return;
      }
      void executeSingleDelete(id);
    },
    [active, executeSingleDelete],
  );

  // 1.1.11：批量删除若连带删掉未被单独选中的子任务，同样弹确认「连同 N 个子任务一起删除？」
  function requestBatchDelete() {
    const ids = [...selected];
    if (ids.length === 0) return;
    const extra = new Set<number>();
    for (const id of ids) {
      for (const descId of collectSubtreeIds(active, id)) {
        if (!selected.has(descId)) extra.add(descId);
      }
    }
    if (extra.size > 0) {
      setPendingDelete({ kind: "batch", count: extra.size });
      return;
    }
    void batchDelete();
  }

  const handleTrash = useCallback(
    (id: number) => {
      requestSingleDelete(id);
    },
    [requestSingleDelete],
  );

  // 1.5.0：拖到底部「加入 Next」悬浮图标：仅加入，不做移除（仅用于 Project 子任务）
  const handleShowInNext = useCallback(
    (id: number) => {
      const tx = useTxStore.getState().active.find((x) => x.id === id);
      if (!tx) return;
      if (tx.show_in_next) {
        showToast("已在 Next 中");
        return;
      }
      void updateTx(id, nextTogglePatch(true)).then(() => showToast("已加入 Next"));
    },
    [updateTx],
  );

  const DeleteButton = ({ t }: { t: Transaction }) => (
    <IconButton
      label="删除"
      icon="delete"
      size="sm"
      tone="danger"
      onClick={(e) => {
        e.stopPropagation();
        requestSingleDelete(t.id);
      }}
    />
  );

  return (
    <section className="view category-view projects-view">
      <ViewHeader title="Projects" count={projects.length} onCreate={() => setAdding(true)}>
        <ListToolbar
          iconOnly
          showSelectToggle={false}
          showBatchBar={false}
          selMode={selMode}
          selectedCount={selected.size}
          onToggleSelMode={toggleSelModeLocal}
          showClean={false}
          cleanDisabled={cleanCount === 0}
          onClean={cleanCompleted}
          onSort={applySort}
          onMove={moveTo}
          onSelectAll={selectAll}
          onClearSel={clearSel}
          onBatchDelete={requestBatchDelete}
        />
      </ViewHeader>

      <div className="list-body" ref={containerRef}>
      {loading && <p className="muted">加载中…</p>}
      {error && <p className="error">出错了：{error}</p>}

      {!loading && projects.length === 0 && (
        <EmptyState>暂无项目</EmptyState>
      )}

      {projectsOrdered.length > 0 && (
      <ul className="tx-list tx-panel">
        <AnimatePresence initial={false}>
        {projectsOrdered.map((p) => {
          const kids = childrenOf(p.id);
          const { pending: pendingKids, completed: completedKids } = partitionProjectChildren(kids);
          const pendingIds = pendingKids.map((k) => k.id);
          const completedIds = completedKids.map((k) => k.id);
          const isCompletedExpanded = expandedCompleted.has(p.id);
          // 0.1.13：父事务完成态由子事务派生——全部子事务完成则父项视为完成，
          // 不再提供手动复选框（无子事务时保留手动复选框）。
          const allDone = kids.length > 0 && kids.every((k) => k.status === "completed");
          const parentDone = p.status === "completed" || allDone;
          const pClass =
            "tx-item project-node" +
            (parentDone ? " done" : "") +
            (p.priority != null ? ` pri-row-${p.priority}` : "");
          const isExpanded = expanded.has(p.id);
          const renderChildRow = (c: Transaction) => {
            const isDone = c.status === "completed";
            const cClass =
              "tx-child" +
              (isDone ? " done" : "") +
              (c.priority != null ? ` pri-row-${c.priority}` : "");
            return (
              <TxRow
                key={c.id}
                tx={c}
                motionLayout={dragId == null ? "position" : false}
                className={
                  cClass + " draggable-row" +
                  (selMode ? " sel-clickable" : "") +
                  (dragId === c.id ? " dragging" : "") +
                  (overIdx === c.id && dragId !== c.id
                    ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
                    : "") +
                  (selMode && selected.has(c.id) ? " selected" : "")
                }
                rowProps={{
                  "data-drag-idx": c.id,
                  "data-tx-row-body": "",
                  tabIndex: 0,
                  role: "button",
                  "aria-label": c.title,
                  title: selMode
                    ? "点击整行选中/取消"
                    : isDone
                      ? "已完成（只读，可删除或 Ctrl+点击多选）"
                      : "单击编辑，长按拖拽，Ctrl+点击多选",
                  onPointerDown: (e) => {
                    e.stopPropagation();
                    if (selMode) return;
                    // 未完成子项仅在 pending 区间内拖拽，避免落入已完成收纳区；重排时保留 completed 在末尾。
                    startDrag(
                      e,
                      c.id,
                      pendingIds,
                      (nextPending) => reorder([...nextPending, ...completedIds]),
                      {
                        allowCrossCat: true,
                        onCatTarget: childCatTarget,
                        allowReparent: true,
                        onReparent: childReparent,
                        excludeParentId: c.parent_id ?? undefined,
                        disabled: isDone,
                        onDisabledPress: () => showToast("已完成事务无法拖拽"),
                        onTrash: handleTrash,
                        onNext: handleShowInNext,
                      },
                    );
                  },
                  onClick: (e) => {
                    e.stopPropagation();
                    if (consumeJustDragged()) return;
                    if ((e.ctrlKey || e.metaKey) && !selMode) {
                      e.preventDefault();
                      setSelMode(true);
                      setSelected(new Set([c.id]));
                      return;
                    }
                    if (selMode) {
                      toggleSel(c.id);
                      return;
                    }
                    if ((e.target as HTMLElement).closest("button, input, textarea, select, a, label, [data-note-id]")) {
                      return;
                    }
                    if (isDone) return;
                    setEditingChild(true);
                    setEditing(c);
                  },
                  onKeyDown: (e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      if (selMode) toggleSel(c.id);
                      else if (!isDone) {
                        setEditingChild(true);
                        setEditing(c);
                      }
                    }
                  },
                }}
                gutter={selMode ? "sel" : "done"}
                selected={selected.has(c.id)}
                onToggleSelect={() => toggleSel(c.id)}
                done={isDone}
                doneDisabled={isDone}
                onToggleDone={() => {
                  toggleComplete(c.id);
                }}
                showMeta={true}
                expandedNoteId={expandedNoteId}
                setExpandedNoteId={setExpandedNoteId}
                actions={
                  !selMode ? (
                    <div className="tx-actions">
                      {!isDone && <NextToggleButton t={c} iconOnly />}
                      {isDone && <DeleteButton t={c} />}
                    </div>
                  ) : null
                }
              />
            );
          };
          return (
            <motion.li
              key={p.id}
              layout={dragId == null ? "position" : false}
              initial={ROW_INITIAL}
              animate={ROW_ANIMATE}
              exit={ROW_EXIT}
              transition={ROW_TRANSITION}
              data-drag-idx={p.id}
              data-parent-id={p.id}
              data-tx-row-body=""
              tabIndex={0}
              role="button"
              aria-expanded={isExpanded}
              aria-label={p.title}
              title={selMode ? "点击整行选中/取消" : "单击编辑，点左侧箭头展开/收起，长按拖拽，Ctrl+点击多选"}
              className={
                pClass + " draggable-row" +
                (selMode ? " sel-clickable" : "") +
                (dragId === p.id ? " dragging" : "") +
                (overIdx === p.id && dragId !== p.id
                  ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
                  : "") +
                (selMode && selected.has(p.id) ? " selected" : "")
              }
              onPointerDown={(e) => {
                if (selMode) return;
                startDrag(e, p.id, projectsOrdered.map((x) => x.id), reorder, {
                  allowCrossCat: true,
                  onCatTarget: parentCatTarget,
                  disabled: parentDone,
                  onDisabledPress: () => showToast("已完成事务无法拖拽"),
                  onTrash: handleTrash,
                });
              }}
              onClick={(e) => {
                if (consumeJustDragged()) return;
                if ((e.ctrlKey || e.metaKey) && !selMode) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSelMode(true);
                  setSelected(new Set([p.id]));
                  return;
                }
                if (selMode) {
                  e.stopPropagation();
                  toggleSel(p.id);
                  return;
                }
                if ((e.target as HTMLElement).closest("button, input, textarea, select, a, label, [data-note-id]")) {
                  return;
                }
                setEditingChild(false);
                setEditing(p);
              }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (selMode) toggleSel(p.id);
                  else {
                    setEditingChild(false);
                    setEditing(p);
                  }
                }
              }}
            >
              {/* 0.1.16：父事务行改为纵向结构，子列表占满整行宽度 */}
              <div className="proj-top">
                <TxGutter
                  mode={selMode ? "sel" : "none"}
                  selected={selected.has(p.id)}
                  onToggleSelect={() => toggleSel(p.id)}
                />
                <TxMain
                  tx={p}
                  showMeta={true}
                  expandedNoteId={expandedNoteId}
                  setExpandedNoteId={setExpandedNoteId}
                  leadingSlot={
                    <>
                      <button
                        type="button"
                        className="tx-caret"
                        aria-label={isExpanded ? "收起子事务" : "展开子事务"}
                        aria-expanded={isExpanded}
                        title={isExpanded ? "收起子事务" : "展开子事务"}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleExpand(p.id);
                        }}
                      >
                        <Icon
                          name="chevron"
                          size={14}
                          className={isExpanded ? "tx-caret-icon expanded" : "tx-caret-icon"}
                        />
                      </button>
                      {!parentDone && p.priority != null && p.priority >= 2 && (
                        <span
                          className={`proj-pri-dot pri-${p.priority}`}
                          title={`优先级 P${p.priority}`}
                          aria-label={`优先级 P${p.priority}`}
                          role="img"
                        />
                      )}
                    </>
                  }
                  trailingSlot={
                    kids.length > 0 ? (() => {
                      const doneKids = kids.filter((k) => k.status === "completed").length;
                      const pct = Math.round((doneKids / kids.length) * 100);
                      return (
                        <div
                          className="proj-progress"
                          title={`${doneKids}/${kids.length} 子事务已完成`}
                        >
                          <div className="proj-progress-bar">
                            <div
                              className="proj-progress-fill"
                              style={{ width: pct + "%" }}
                            />
                          </div>
                          <span className="proj-progress-text">
                            {doneKids}/{kids.length}
                          </span>
                        </div>
                      );
                    })() : null
                  }
                />

                {!selMode && (
                  <div className="project-actions tx-actions">
                    {/* 0.1.13：对当前父事务的子事务单独排序 */}
                    {kids.length > 0 && (
                      <div
                        className="dropdown"
                        ref={childSortFor === p.id ? childSortRef : undefined}
                      >
                        <IconButton
                          label="子排序"
                          icon="sort"
                          size="sm"
                          active={childSortFor === p.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            setChildSortFor((v) => (v === p.id ? null : p.id));
                          }}
                        />
                        {childSortFor === p.id && (
                          <div className="dropdown-menu">
                            <button
                              type="button"
                              className="dropdown-item"
                              onClick={(e) => { e.stopPropagation(); sortChildren(p.id, "priority"); }}
                            >
                              按优先度
                            </button>
                            <button
                              type="button"
                              className="dropdown-item"
                              onClick={(e) => { e.stopPropagation(); sortChildren(p.id, "time"); }}
                            >
                              按时间
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    <IconButton
                      label="添加子事项"
                      icon="add"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openInlineAdd(p.id);
                      }}
                    />
                    {parentDone && <DeleteButton t={p} />}
                  </div>
                )}
              </div>

              {/* 0.1.16 / 2.0：子列表作为父 li 的直接子节点，展开时沿细引导竖线缩进为独立微卡 */}
              <AnimatePresence initial={false}>
              {isExpanded && (kids.length > 0 || inlineAddFor === p.id) && (
                <motion.ul
                  key={`children-${p.id}`}
                  className="tx-children"
                  initial={{ opacity: 0, height: 0, overflow: "hidden" }}
                  animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
                  exit={{ opacity: 0, height: 0, overflow: "hidden" }}
                  transition={{ duration: 0.15, ease: UI_EASE }}
                >
                  <AnimatePresence initial={false}>
                  {pendingKids.map(renderChildRow)}
                  </AnimatePresence>
                  {inlineAddFor === p.id && (
                    <li
                      className="tx-child tx-child-inline-add"
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      <Icon name="add" size={14} className="tx-inline-add-icon" />
                      <input
                        ref={inlineInputRef}
                        type="text"
                        className="tx-inline-add-input"
                        placeholder="输入子事项，回车添加，可粘贴多行（Esc 收起）"
                        value={inlineDraft}
                        onChange={(e) => setInlineDraft(e.target.value)}
                        onPaste={(e) => void handleInlinePaste(p.id, e)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            e.stopPropagation();
                            void submitInlineAdd(p.id);
                          } else if (e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            setInlineDraft("");
                            setInlineAddFor(null);
                          }
                        }}
                        onBlur={() => {
                          if (!inlineDraft.trim() && !inlineSubmittingRef.current) {
                            setInlineAddFor(null);
                          }
                        }}
                      />
                    </li>
                  )}
                  {completedKids.length > 0 && (
                    <li className="tx-child-completed-group">
                      <button
                        type="button"
                        className="tx-completed-toggle"
                        aria-expanded={isCompletedExpanded}
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCompletedExpand(p.id);
                        }}
                      >
                        <Icon
                          name="chevron"
                          size={12}
                          className={isCompletedExpanded ? "tx-caret-icon expanded" : "tx-caret-icon"}
                        />
                        <span>已完成 {completedKids.length} 项</span>
                      </button>
                      <AnimatePresence initial={false}>
                        {isCompletedExpanded && (
                          <motion.ul
                            key={`completed-${p.id}`}
                            className="tx-children-completed"
                            initial={{ opacity: 0, height: 0, overflow: "hidden" }}
                            animate={{ opacity: 1, height: "auto", transitionEnd: { overflow: "visible" } }}
                            exit={{ opacity: 0, height: 0, overflow: "hidden" }}
                            transition={{ duration: 0.15, ease: UI_EASE }}
                          >
                            <AnimatePresence initial={false}>
                              {completedKids.map(renderChildRow)}
                            </AnimatePresence>
                          </motion.ul>
                        )}
                      </AnimatePresence>
                    </li>
                  )}
                </motion.ul>
              )}
              </AnimatePresence>
            </motion.li>
          );
        })}
        </AnimatePresence>
      </ul>
      )}
      </div>

      <AnimatePresence>
        {selMode && (
          <BatchBar
            key="batch-bar"
            count={selected.size}
            onSelectAll={selectAll}
            onCancel={() => {
              clearSel();
              setSelMode(false);
            }}
            onMove={moveTo}
            onDelete={requestBatchDelete}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editing && (
          <EditModal
            key="edit"
            tx={editing}
            hideCategory={editingChild}
            onClose={() => setEditing(null)}
          />
        )}
        {adding && (
          <AddModal key="add" category="project" onClose={() => setAdding(false)} />
        )}
        {pendingDelete && (
          <DeleteSubtreeModal
            key="delete-subtree"
            title={pendingDelete.kind === "single" ? pendingDelete.tx.title : undefined}
            descendantCount={pendingDelete.count}
            onCancel={() => setPendingDelete(null)}
            onConfirm={() => {
              const target = pendingDelete;
              setPendingDelete(null);
              if (target.kind === "single") {
                void executeSingleDelete(target.tx.id);
              } else {
                void batchDelete();
              }
            }}
          />
        )}
      </AnimatePresence>

      {/* 0.1.20：拖拽浮层收敛为共享 DragGhost */}
      <DragGhost tx={dragTx} pos={dragPos} />
    </section>
  );
}
