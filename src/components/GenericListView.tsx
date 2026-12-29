// 列表视图合并（0.1.19）：把 InboxView 与 CategoryListView 抽成一个 GenericListView。
// 两者 90% 同构（列表渲染 / 拖拽接线 / 备注展开 / 多选逻辑完全一致），
// 仅数据来源与工具栏/行操作有差异，用 mode 参数区分：
//   - mode === "inbox"：数据来自 store.inbox（status=inbox），工具栏有「批量转换」，行无完成勾选、删除走 removeInbox。
//   - mode 为某类别：数据来自 store.active 按类别过滤，工具栏有「一键清理 / 排序 / 移动到」，行有完成勾选、删除走 deleteTx。
// Project 树状视图（含子列表改父拖拽）结构不同，保持独立 ProjectListView，不并入本组件。
// 0.1.10：多选模式（批量删除 / 批量移动）、排序工具栏。
// 0.1.11：灵感无时间/优先度，故去掉排序按钮（inbox 模式）；多选进入后批量功能以边框分组；圆形选中框。
// 0.1.16：备注默认一行收起，点击展开，点其它地方自动收起（useNoteExpand + Note）。
// 0.1.17：跨类别拖到左侧导航栏改类别（inbox↔类别禁止互转）。
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTxStore } from "../store/useTxStore";
import { ROW_ANIMATE, ROW_EXIT, ROW_INITIAL, ROW_TRANSITION } from "../utils/motion";
import type { Category, Transaction } from "../types/transaction";
import {
  CATEGORY_LABELS,
  CAT_MAP,
  byOrder,
  byPriority,
  byTime,
  byCompletion,
} from "../types/transaction";

import EditModal from "./EditModal";
import AddModal from "./AddModal";
import ConvertModal from "./ConvertModal";
import { TxGutter, TxMain } from "./TxRow";
import DragGhost from "./DragGhost";
import { useListDrag } from "../hooks/useListDrag";
import { showToast } from "../toast";
import { useNoteExpand } from "../hooks/useNoteExpand";
import { useSelection } from "../hooks/useSelection";
import { useListActions } from "../hooks/useListActions";
import { buildCategoryPatch, canShowInNext, mergeSnapshotsForRestore, nextTogglePatch } from "../services/transactionService";
import ListToolbar from "./ListToolbar";
import NextToggleButton from "./NextToggleButton";
import ViewHeader from "./common/ViewHeader";
import Icon from "./common/Icon";
import IconButton from "./common/IconButton";
import EmptyState from "./common/EmptyState";
import BatchBar from "./common/BatchBar";

type ListViewMode = "inbox" | Category;

interface GenericListViewProps {
  mode: ListViewMode;
}

export default function GenericListView({ mode }: GenericListViewProps) {
  const {
    inbox,
    active,
    loading,
    error,
    loadInbox,
    loadActive,
    createTx,
    removeInbox,
    updateTx,
    toggleComplete,
    deleteTx,
    reorder,
    restoreSnapshots,
  } = useTxStore();

  const inboxMode = mode === "inbox";

  const [editing, setEditing] = useState<Transaction | null>(null);
  const [converting, setConverting] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState(false);
  // Inbox 记事本模式：行内直接输入 + 支持多行粘贴（对齐 ProjectListView，零打断收集心流）
  const [inlineDraft, setInlineDraft] = useState("");
  const inlineInputRef = useRef<HTMLInputElement>(null);
  const inlineSubmittingRef = useRef(false);
  // Inbox 批量转换队列（0.1.13）
  const [batchQueue, setBatchQueue] = useState<Transaction[]>([]);
  const [batchIdx, setBatchIdx] = useState(0);
  const { dragId, overIdx, overHalf, dragPos, startDrag, consumeJustDragged } = useListDrag();
  const { expandedNoteId, setExpandedNoteId, containerRef } = useNoteExpand();

  // 数据源：inbox 模式取 store.inbox；类别模式取 store.active 并按 mode 过滤
  const items = useMemo(() => {
    if (inboxMode) return inbox;
    if (mode === "next_action") {
      return active.filter(
        (t) =>
          (t.category === "next_action" && t.parent_id === null) ||
          t.show_in_next,
      );
    }
    return active.filter((t) => t.category === mode && t.parent_id === null);
  }, [inboxMode, inbox, active, mode]);

  const ordered = useMemo(() => [...items].sort(byOrder), [items]);

  // 0.1.20：选择状态收敛到 useSelection hook
  const {
    selMode,
    setSelMode,
    selected,
    setSelected,
    toggleSelMode,
    toggleSel,
    selectAll,
    clearSel,
  } = useSelection({ items: ordered });

  // 首次进入且尚未加载过对应数据时拉取；切换分类直接客户端过滤，不再请求
  useEffect(() => {
    if (inboxMode) {
      if (inbox.length === 0) loadInbox();
    } else {
      if (active.length === 0) loadActive();
    }
  }, [inboxMode, inbox.length, active.length, loadInbox, loadActive]);

  // 切换 mode 时重置多选
  useEffect(() => {
    setSelMode(false);
    setSelected(new Set());
  }, [mode, setSelMode, setSelected]);

  // 2.0：按 Esc 退出按需多选态（与 NextView 统一）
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

  // 监听全局「快速新增」事件（App 在按 Enter 时派发）：
  // Inbox 记事本模式直接聚焦行内输入框（零打断），其余类别仍打开 AddModal。
  const focusInlineInput = useCallback(() => {
    inlineInputRef.current?.scrollIntoView({ block: "nearest" });
    inlineInputRef.current?.focus();
  }, []);

  useEffect(() => {
    const h = () => {
      if (inboxMode) focusInlineInput();
      else setAdding(true);
    };
    window.addEventListener("nowtree:quick-add", h);
    return () => window.removeEventListener("nowtree:quick-add", h);
  }, [inboxMode, focusInlineInput]);

  async function submitInlineInbox() {
    const title = inlineDraft.trim();
    if (!title || inlineSubmittingRef.current) return;
    inlineSubmittingRef.current = true;
    try {
      await createTx({
        title,
        category: null,
        status: "inbox",
        priority: 1,
        deadline_type: "none",
        deadline_date: null,
        reminder_time: null,
      });
      setInlineDraft("");
      requestAnimationFrame(() => focusInlineInput());
    } finally {
      inlineSubmittingRef.current = false;
    }
  }

  async function handleInlineInboxPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text");
    if (!/\r?\n/.test(text)) return;
    e.preventDefault();
    const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (lines.length === 0 || inlineSubmittingRef.current) return;
    inlineSubmittingRef.current = true;
    try {
      for (const title of lines) {
        await createTx({
          title,
          category: null,
          status: "inbox",
          priority: 1,
          deadline_type: "none",
          deadline_date: null,
          reminder_time: null,
        });
      }
      setInlineDraft("");
      showToast(`已记录 ${lines.length} 条灵感`);
      requestAnimationFrame(() => focusInlineInput());
    } finally {
      inlineSubmittingRef.current = false;
    }
  }


  // ===== 工具栏动作（统一收口到 useListActions，0.1.20 B3；1.1.6 去掉二次确认）=====
  const listActions = useListActions({
    selected,
    setSelected,
    selMode,
    setSelMode,
    // 选中「已完成」的 id（类别模式：ordered 中已完成的）
    getCompletedIds: () =>
      ordered.filter((t) => t.status === "completed").map((t) => t.id),
    // 删除方式：inbox 走 removeInbox，类别走 deleteTx，返回被删快照供撤销
    deleteSelected: inboxMode
      ? async (ids) => {
          const groups: Transaction[][] = [];
          for (const id of ids) groups.push(await removeInbox(id));
          return mergeSnapshotsForRestore(groups);
        }
      : async (ids) => {
          const groups: Transaction[][] = [];
          for (const id of ids) groups.push(await deleteTx(id));
          return mergeSnapshotsForRestore(groups);
        },
  });
  const { cleanCompleted, batchDelete, moveTo, cleanCount } = listActions;
  function applySort(m: "priority" | "time" | "completion") {
    const sorted = [...items].sort(
      m === "priority" ? byPriority : m === "completion" ? byCompletion : byTime,
    );
    listActions.applySort(sorted.map((t) => t.id));
  }

  // Inbox 批量转换队列（0.1.13）
  function startBatch() {
    const q = [...ordered];
    if (q.length === 0) return;
    setBatchQueue(q);
    setBatchIdx(0);
  }
  function advanceBatch() {
    const n = batchIdx + 1;
    if (n >= batchQueue.length) {
      setBatchQueue([]);
      setBatchIdx(0);
    } else {
      setBatchIdx(n);
    }
  }
  function abortBatch() {
    setBatchQueue([]);
    setBatchIdx(0);
  }

  // 0.1.17：跨类别拖拽落点——拖到左侧导航栏改类别（在此命名为 changeCategoryOnDrop 以表意）。
  // 规则：inbox 禁止互转（拖到 Inbox 导航不高亮、无操作）；拖到自己所在类别的导航 = 无操作；
  //       原生 next_action 项离开 Next：清 parent_id / time_slot / show_in_next；
  //       改成顶层 Project：清 show_in_next / time_slot（父 Project 不作为 Next 项）；
  //       someday / waiting 互转：仅改 category，**保持 show_in_next 与 time_slot（不影响 Next 展示状态）**。
  // 类别迁移规则收口到 service（见 buildCategoryPatch）：inbox 互转 / 拖到自己类别
  // 由上面早返回拦截；这里只负责「原生 next_action 离开 Next 清父子关系」等补丁。
  function changeCategoryOnDrop(id: number, cat: string) {
    if (cat === "inbox" || cat === mode) return;
    const tx = active.find((t) => t.id === id);
    if (!tx) return;
    const c = CAT_MAP[cat];
    if (!c) return;
    updateTx(id, buildCategoryPatch(tx, c));
  }

  const dragTx = dragId != null ? items.find((t) => t.id === dragId) ?? null : null;

  // 1.1.11：单条删除统一逻辑（行内按钮 & 拖垃圾桶共用）——物理删 + 5 秒快照撤销条。
  const handleSingleDelete = useCallback(
    async (id: number) => {
      const removed = inboxMode ? await removeInbox(id) : await deleteTx(id);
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
    [inboxMode, removeInbox, deleteTx, restoreSnapshots],
  );

  const handleTrash = useCallback(
    (id: number) => {
      void handleSingleDelete(id);
    },
    [handleSingleDelete],
  );

  // 1.5.0：拖到底部「加入 Next」悬浮图标：仅加入，不做移除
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

  const titleText = inboxMode ? "Inbox" : CATEGORY_LABELS[mode as Category];

  return (
    <section className={"view " + (inboxMode ? "inbox-view" : "category-view")}>
      <ViewHeader
        title={titleText}
        count={items.length}
        onCreate={inboxMode ? undefined : () => setAdding(true)}
      >
        <ListToolbar
          iconOnly
          showSelectToggle={false}
          showBatchBar={false}
          selMode={selMode}
          selectedCount={selected.size}
          onToggleSelMode={toggleSelMode}
          showClean={false}
          cleanDisabled={cleanCount === 0}
          onClean={cleanCompleted}
          showSort={!inboxMode}
          onSort={applySort}
          showMove={!inboxMode}
          onMove={moveTo}
          onSelectAll={selectAll}
          onClearSel={clearSel}
          onBatchDelete={batchDelete}
          extra={
            inboxMode ? (
              <>
                <IconButton
                  label="批量转换"
                  title={inbox.length === 0 ? "Inbox 为空" : "批量转换"}
                  icon="convert"
                  onClick={startBatch}
                  disabled={inbox.length === 0}
                />
                {batchQueue.length > 0 && (
                  <>
                    <span className="batch-progress">
                      {Math.min(batchIdx + 1, batchQueue.length)}/{batchQueue.length}
                    </span>
                    <button type="button" className="btn-ghost" onClick={abortBatch}>
                      退出批量
                    </button>
                  </>
                )}
              </>
            ) : null
          }
        />
      </ViewHeader>

      <div className="list-body" ref={containerRef}>
        {loading && <p className="muted">加载中…</p>}
        {error && <p className="error">出错了：{error}</p>}
        {!loading && !inboxMode && items.length === 0 && (
          <EmptyState>
            {`暂无 ${CATEGORY_LABELS[mode as Category]} 事务`}
          </EmptyState>
        )}

        {(ordered.length > 0 || (inboxMode && !loading)) && (
          <ul className="tx-list tx-panel">
            <AnimatePresence initial={false}>
            {ordered.map((t) => (
              <motion.li
                key={t.id}
                layout={dragId == null ? "position" : false}
                initial={ROW_INITIAL}
                animate={ROW_ANIMATE}
                exit={ROW_EXIT}
                transition={ROW_TRANSITION}
                data-drag-idx={t.id}
                data-tx-row-body=""
                tabIndex={0}
                role="button"
                aria-label={t.title}
                title={selMode ? "点击整行选中/取消" : "单击编辑，长按拖拽，Ctrl+点击多选"}
                className={
                  "tx-item draggable-row" +
                  (selMode ? " sel-clickable" : "") +
                  (!inboxMode && t.status === "completed" ? " done" : "") +
                  (!inboxMode && t.priority != null ? ` pri-row-${t.priority}` : "") +
                  (dragId === t.id ? " dragging" : "") +
                  (overIdx === t.id && dragId !== t.id
                    ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
                    : "") +
                  ((selMode && selected.has(t.id)) ? " selected" : "")
                }
                onPointerDown={(e) => {
                  if (selMode) return;
                  const opts = inboxMode
                    ? { onTrash: handleTrash }
                    : {
                        allowCrossCat: true,
                        onCatTarget: changeCategoryOnDrop,
                        disabled: t.status === "completed",
                        onDisabledPress: () => showToast("已完成事务无法拖拽"),
                        onTrash: handleTrash,
                        ...(t.category && canShowInNext(t.category) ? { onNext: handleShowInNext } : {}),
                      };
                  startDrag(e, t.id, ordered.map((x) => x.id), reorder, opts);
                }}
                onClick={(e) => {
                  if (consumeJustDragged()) return;
                  if ((e.ctrlKey || e.metaKey) && !selMode) {
                    e.preventDefault();
                    setSelMode(true);
                    setSelected(new Set([t.id]));
                    return;
                  }
                  if (selMode) {
                    toggleSel(t.id);
                    return;
                  }
                  if ((e.target as HTMLElement).closest("button, input, textarea, select, a, label, [data-note-id]")) {
                    return;
                  }
                  setEditing(t);
                }}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (selMode) toggleSel(t.id);
                    else setEditing(t);
                  }
                }}
              >
                <TxGutter
                  mode={selMode ? "sel" : (!inboxMode ? "done" : "none")}
                  selected={selected.has(t.id)}
                  onToggleSelect={() => toggleSel(t.id)}
                  done={t.status === "completed"}
                  onToggleDone={() => {
                    toggleComplete(t.id);
                  }}
                />
                <TxMain
                  tx={t}
                  showMeta={!inboxMode}
                  showSource={mode === "next_action"}
                  expandedNoteId={expandedNoteId}
                  setExpandedNoteId={setExpandedNoteId}
                />
                {!selMode && (!inboxMode || batchQueue.length === 0) && (
                  <div className="tx-actions">
                    {inboxMode && (
                      <button
                        type="button"
                        className="tx-action-text"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConverting(t);
                        }}
                      >
                        整理
                      </button>
                    )}
                    {!inboxMode && canShowInNext(mode) && (
                      <NextToggleButton t={t} iconOnly />
                    )}
                    {inboxMode ? (
                      <IconButton
                        label="删除"
                        icon="delete"
                        size="sm"
                        tone="danger"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleSingleDelete(t.id);
                        }}
                      />
                    ) : (
                      t.status === "completed" && (
                        <IconButton
                          label="删除"
                          icon="delete"
                          size="sm"
                          tone="danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSingleDelete(t.id);
                          }}
                        />
                      )
                    )}
                  </div>
                )}
              </motion.li>
            ))}
            </AnimatePresence>
            {inboxMode && !selMode && (
              <li
                className="tx-item inbox-inline-add"
                onClick={() => inlineInputRef.current?.focus()}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <Icon name="add" size={14} className="tx-inline-add-icon" />
                <input
                  ref={inlineInputRef}
                  type="text"
                  className="tx-inline-add-input"
                  placeholder="记一条灵感，回车添加，可粘贴多行…"
                  aria-label="新增灵感"
                  value={inlineDraft}
                  onChange={(e) => setInlineDraft(e.target.value)}
                  onPaste={(e) => void handleInlineInboxPaste(e)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      e.stopPropagation();
                      void submitInlineInbox();
                    } else if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setInlineDraft("");
                      e.currentTarget.blur();
                    }
                  }}
                />
              </li>
            )}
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
            onMove={!inboxMode ? moveTo : undefined}
            onDelete={batchDelete}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {converting && batchQueue.length === 0 && (
          <ConvertModal key="convert-single" tx={converting} onClose={() => setConverting(null)} />
        )}
        {editing && (
          <EditModal
            key="edit"
            tx={editing}
            inbox={inboxMode}
            onDelete={inboxMode ? () => removeInbox(editing.id) : undefined}
            onClose={() => setEditing(null)}
          />
        )}
        {adding && <AddModal key="add" category={mode} onClose={() => setAdding(false)} />}
      </AnimatePresence>

      <AnimatePresence mode="wait">
        {batchQueue.length > 0 && batchIdx < batchQueue.length && (
          <ConvertModal
            key={batchQueue[batchIdx].id}
            tx={batchQueue[batchIdx]}
            onConverted={advanceBatch}
            onClose={abortBatch}
          />
        )}
      </AnimatePresence>

      <DragGhost tx={dragTx} pos={dragPos} />
    </section>
  );
}
