// Next Actions 分栏视图（0.1.16）。
// 左栏：未分配时段的 Next 事务（time_slot === "none"），保留原「下一步」子页面语义；
// 右栏：早 / 午 / 晚 三个时段栏，把左栏事务长按拖入即分配时段（time_slot），
//   拖回左栏则取消分配。分配的时段持久化到本地库，影响「启动弹窗」的今日任务。
// 工具栏（一键清理 / 排序 / 多选）复用 CategoryListView 的同款逻辑，作用于全部 Next 事务。
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { useTxStore } from "../store/useTxStore";
import { getSlotBounds, SLOT_BOUNDS_EVENT, type SlotBounds } from "../utils/slotBounds";
import { SLOT_FADE_TRANSITION } from "../utils/motion";
import type { Transaction, TimeSlot } from "../types/transaction";
import {
  byNextOrder,
  byPriority,
  byTime,
  byCompletion,
  TIME_SLOT_LABELS,
  CAT_MAP,
} from "../types/transaction";
import { isHabitDueToday, isHabitTx } from "../services/habitService";
import { addToFocusList, loadFocusIds, removeFromFocusList } from "../utils/focusList";
import EditModal from "./EditModal";
import AddModal from "./AddModal";
import HabitDetailModal from "./HabitDetailModal";
import HabitFormModal from "./HabitFormModal";
import { showToast } from "../toast";
import { useNoteExpand } from "../hooks/useNoteExpand";
import { useSelection } from "../hooks/useSelection";
import { useListActions } from "../hooks/useListActions";
import TxRow from "./TxRow";
import DragGhost from "./DragGhost";
import ListToolbar from "./ListToolbar";
import ViewHeader from "./common/ViewHeader";
import BatchBar from "./common/BatchBar";
import {
  LONG_PRESS_MS,
  AUTOSCROLL_EDGE_PX,
  AUTOSCROLL_STEP_PX,
  findScrollableAncestor,
  hitRowUnshifted,
  enterDragVisuals,
  exitDragVisuals,
  isBeyondThreshold,
  isInDropDockZone,
} from "../hooks/dragUtils";
import {
  canDeferToTomorrow,
  deferToTomorrowPatch,
  mergeSnapshotsForRestore,
} from "../services/transactionService";

const SLOTS: TimeSlot[] = ["morning", "noon", "evening"];

const padHour = (h: number) => String(h).padStart(2, "0");

function slotRangeText(slot: TimeSlot, b: SlotBounds): string {
  if (slot === "morning") return `${padHour(b.morningStart)}–${padHour(b.noonStart)}`;
  if (slot === "noon") return `${padHour(b.noonStart)}–${padHour(b.eveningStart)}`;
  if (slot === "evening") return `${padHour(b.eveningStart)}–24`;
  return "";
}

// 1.3.1：三时段线性图标（早日出 / 午太阳 / 晚弯月），取消竖线避免与内容冲突
const SLOT_ICONS: Record<Exclude<TimeSlot, "none">, JSX.Element> = {
  morning: (
    <svg className="slot-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 2v4M4.93 10.93l2.83 2.83M19.07 10.93l-2.83 2.83M2 18h20M7 18a5 5 0 0 1 10 0" />
    </svg>
  ),
  noon: (
    <svg className="slot-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  ),
  evening: (
    <svg className="slot-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
    </svg>
  ),
};

// 注意：LONG_PRESS_MS / DRAG_THRESHOLD / findScrollableAncestor / rowHalfOf / nearestRowEl
// 已从本地拷贝改为从 ../hooks/dragUtils 引入（0.1.19 共享，消除与 useListDrag 的重复）。

export default function NextView({
  openSlot,
  setOpenSlot,
  focusOpen = false,
}: {
  openSlot: TimeSlot | null;
  setOpenSlot: (s: TimeSlot | null) => void;
  focusOpen?: boolean;
}) {
  const { active, history, todayKey, loadActive, loadHistory, updateTx, toggleComplete, skipHabit, deleteTx, reorderNext, restoreSnapshots } = useTxStore();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [detailHabitId, setDetailHabitId] = useState<number | null>(null);
  const [editingHabit, setEditingHabit] = useState<Transaction | null>(null);
  const [adding, setAdding] = useState(false);
  const { expandedNoteId, setExpandedNoteId, containerRef } = useNoteExpand();
  const [slotBounds, setSlotBounds] = useState<SlotBounds>(() => getSlotBounds());

  useEffect(() => {
    const sync = () => setSlotBounds(getSlotBounds());
    window.addEventListener(SLOT_BOUNDS_EVENT, sync);
    return () => window.removeEventListener(SLOT_BOUNDS_EVENT, sync);
  }, []);

  // 拖拽：dragId 当前拖动项；overSlot 悬停的栏（"left"=左栏）；overIdx 同栏内悬停目标行 id（排序指示）；overHalf 光标在目标行的上/下半（决定插上/插下）
  const [dragId, setDragId] = useState<number | null>(null);
  const [overSlot, setOverSlot] = useState<TimeSlot | "left" | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);
  const [overHalf, setOverHalf] = useState<"top" | "bottom" | null>(null);
  // 拖拽浮层（drag ghost）：跟随光标的半透明预览卡片
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  // 三时段「收纳文件夹」：一次只展开一个时段，其余收起；点标题切换。
  // openSlot / setOpenSlot 由 App 以 props 传入，切走再切回 Next 时保留上次展开项。
  const slotDragRef = useRef<{ id: number } | null>(null);
  // 自动滚动时用的镜像 ref，避免闭包读不到最新落点
  const overSlotRef = useRef<TimeSlot | "left" | null>(null);
  const overIdxRef = useRef<number | null>(null);
  const overHalfRef = useRef<"top" | "bottom" | null>(null);
  // 刚发生过拖拽：在紧接的 click 上抑制，避免误触（多选模式下误选/取消）
  const justDraggedRef = useRef(false);

  useEffect(() => {
    if (active.length === 0) loadActive();
    void loadHistory();
  }, [active.length, loadActive, loadHistory]);

  // 监听全局「快速新增」事件（App 在按 Enter 时派发）→ 打开新增 Next 弹窗
  useEffect(() => {
    const h = () => setAdding(true);
    window.addEventListener("nowtree:quick-add", h);
    return () => window.removeEventListener("nowtree:quick-add", h);
  }, []);

  // 全部 Next 事务（含 project 子事务 show_in_next=1），过滤隐身期习惯（随全局 todayKey 跨零点刷新）
  const items = useMemo(
    () =>
      active.filter(
        (t) =>
          isHabitDueToday(t, todayKey) &&
          ((t.category === "next_action" && t.parent_id === null) ||
            t.show_in_next),
      ),
    [active, todayKey],
  );
  const ordered = useMemo(() => [...items].sort(byNextOrder), [items]);

  // 0.1.20：选择状态收敛到 useSelection hook
  const {
    selMode,
    setSelMode,
    selected,
    setSelected,
    toggleSel,
    toggleSelMode,
    selectAllFiltered,
    clearSel,
  } = useSelection({ items: ordered });

  // 1.3.3：按 Esc 退出按需多选态
  useEffect(() => {
    if (!selMode) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".modal-overlay")) {
        clearSel();
        setSelMode(false);
      }
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [selMode, clearSel, setSelMode]);

  // 左栏：未分配时段的 Next 事务
  const left = useMemo(
    () => items.filter((t) => t.time_slot === "none").sort(byNextOrder),
    [items],
  );

  // 右栏：按 time_slot 分入三个时段
  const slotItems = useMemo(() => {
    const m: Record<TimeSlot, Transaction[]> = { none: [], morning: [], noon: [], evening: [] };
    for (const t of items) {
      if (t.time_slot !== "none") m[t.time_slot].push(t);
    }
    for (const s of SLOTS) m[s].sort(byNextOrder);
    return m;
  }, [items]);

  // ===== 工具栏动作（统一收口到 useListActions，0.1.20 B3；1.1.6 去掉二次确认）=====
  const listActions = useListActions({
    selected,
    setSelected,
    selMode,
    setSelMode,
    // 1.1.11（Q9）：顶层已完成项真正写 archived_at 归档；Project 子任务仅撤出 Next，不单独归档
    getCompletedIds: () =>
      ordered.filter((t) => t.status === "completed" && t.parent_id === null).map((t) => t.id),
    getDemoteFromNextIds: () =>
      ordered.filter((t) => t.status === "completed" && t.parent_id !== null).map((t) => t.id),
    deleteSelected: async (ids) => {
      if (ids.some((id) => {
        const t = items.find((x) => x.id === id);
        return !!t && isHabitTx(t);
      })) {
        showToast("习惯请到习惯页删除");
        return [];
      }
      const groups: Transaction[][] = [];
      for (const id of ids) groups.push(await deleteTx(id));
      return mergeSnapshotsForRestore(groups);
    },
  });
  const { cleanCompleted, batchDelete, moveTo, cleanCount } = listActions;
  function applySort(mode: "priority" | "time" | "completion") {
    const sorted = [...items].sort(
      mode === "priority" ? byPriority : mode === "completion" ? byCompletion : byTime,
    );
    listActions.applySort(sorted.map((t) => t.id));
  }
  // 全选：仅选中「未分配时段」(left) 的事务（用户要求：工具栏全选只选未分配）
  function selectAll() {
    selectAllFiltered((t) => (t as Transaction).time_slot === "none");
  }
  // 选中某个时段（早/午/晚）list 内的全部事务
  function selectSlot(slot: TimeSlot) {
    setSelected((prev) => {
      const n = new Set(prev);
      for (const t of slotItems[slot]) n.add(t.id);
      return n;
    });
  }
  function toggleSelModeLocal() {
    toggleSelMode();
  }

  // 1.1.11：拖到垃圾桶物理删 + 5 秒快照撤销条（1.3.0：习惯禁止在 Next 删除）
  const handleTrash = useCallback(
    (id: number) => {
      const target = items.find((x) => x.id === id);
      if (target && isHabitTx(target)) {
        showToast("习惯请到习惯页删除");
        return;
      }
      void (async () => {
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
      })();
    },
    [items, deleteTx, restoreSnapshots],
  );

  // 1.7.2：一键把未逾期「今日」推迟到明天（原生项与 show_in_next 外来项同口径），
  // 移回未分配并按需移出最小启动，提供 5 秒撤销还原全部快照字段。
  const handleDeferToTomorrow = useCallback(
    async (tx: Transaction) => {
      if (!canDeferToTomorrow(tx)) return;
      const prevType = tx.deadline_type;
      const prevDate = tx.deadline_date;
      const prevSlot = tx.time_slot;
      const wasInFocus = loadFocusIds().includes(tx.id);
      try {
        await updateTx(tx.id, deferToTomorrowPatch());
      } catch {
        showToast("推迟失败，请稍后重试");
        return;
      }
      if (wasInFocus) removeFromFocusList(tx.id);
      showToast("已推迟到明天", {
        label: "撤销",
        onClick: () => {
          void (async () => {
            try {
              await updateTx(tx.id, {
                deadline_type: prevType,
                ...(prevDate === null ? { clear_deadline_date: true } : { deadline_date: prevDate }),
                time_slot: prevSlot,
              });
              if (wasInFocus) addToFocusList(tx.id);
              showToast("已撤销推迟");
            } catch {
              showToast("撤销失败，请稍后重试");
            }
          })();
        },
      });
    },
    [updateTx],
  );

  // 2.0：常规行尾清空（单击整行编辑）；习惯行 hover/focus 留「跳过今日」
  const renderRowActions = (t: Transaction) => {
    if (selMode || dragId != null) return null;
    if (isHabitTx(t)) {
      return (
        <div className="tx-actions">
          <button
            type="button"
            className="tx-action-text"
            onClick={(e) => {
              e.stopPropagation();
              void skipHabit(t.id);
            }}
            title="今天不做，隐身到下次到期日"
          >
            跳过今日
          </button>
        </div>
      );
    }
    return null;
  };

  // ===== 拖拽：长按后在同栏内拖动排序；或拖到其它时段/左栏改分配 =====
  function slotOfId(id: number): TimeSlot | "left" {
    const t = items.find((x) => x.id === id);
    if (!t || t.time_slot === "none") return "left";
    return t.time_slot;
  }
  function listIdsOf(slot: TimeSlot | "left"): number[] {
    return (slot === "left" ? left : slotItems[slot]).map((t) => t.id);
  }
  function startSlotDrag(e: React.PointerEvent, id: number) {
    if (selMode) return;
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, textarea, select, a, label")) return;
    const tx = items.find((t) => t.id === id);
    if (tx && tx.status === "completed") {
      // 0.1.19：已完成事务不可拖动——长按给提示，不进入拖拽
      let pt: number | null = window.setTimeout(() => {
        showToast("已完成事务无法拖拽");
      }, LONG_PRESS_MS);
      const pMove = (ev: PointerEvent) => {
        if (isBeyondThreshold(ev.clientX - startX, ev.clientY - startY)) {
          if (pt != null) {
            clearTimeout(pt);
            pt = null;
          }
        }
      };
      const pUp = () => {
        if (pt != null) {
          clearTimeout(pt);
          pt = null;
        }
      };
      window.addEventListener("pointermove", pMove);
      window.addEventListener("pointerup", pUp);
      return;
    }
    const startX = e.clientX;
    const startY = e.clientY;
    const startEl = (e.target as HTMLElement | null)?.closest("[data-drag-idx]") as HTMLElement | null;
    const listRoot = startEl?.closest(".tx-list") as HTMLElement | null;
    const scroller = findScrollableAncestor(listRoot);
    const srcSlot = slotOfId(id);
    let started = false;
    let rafId: number | null = null;
    let timer: number | null = null;
    let overCatEl: HTMLElement | null = null; // 跨类别：当前高亮的左侧分类导航项
    const lastMove = { ev: null as PointerEvent | null, x: e.clientX, y: e.clientY };

    // 命中的栏：某时段（data-slot）或左栏（data-left-list）
    const hit = (ev: PointerEvent): TimeSlot | "left" | null => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const slot = el?.closest("[data-slot]") as HTMLElement | null;
      if (slot) return slot.dataset.slot as TimeSlot;
      const leftListEl = el?.closest("[data-left-list]") as HTMLElement | null;
      if (leftListEl) return "left";
      return null;
    };
    // 2.0 方案 C：按「还原空槽 margin 偏移后的逻辑坐标」命中行 id + 上/下半，
    // 让真实 38px 空槽可以平滑撑开而零闪烁。
    const rowHalf = (
      ev: PointerEvent,
      targetList: HTMLElement | null,
    ): { rowId: number | null; half: "top" | "bottom" } => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      if (el?.closest(".list-toolbar, .dropdown-menu, .side-menu")) {
        return { rowId: null, half: "top" };
      }
      const root = targetList ?? listRoot ?? findScrollableAncestor(el) ?? el?.closest(".tx-list");
      const hit = hitRowUnshifted(
        root,
        ev.clientY,
        null,
        id,
        { id: overIdxRef.current, half: overHalfRef.current },
      );
      return { rowId: hit.id, half: hit.half };
    };
    // 自动滚动（auto-scroll）：拖到列表上下边缘时，让实际可滚动祖先自己滚，
    // 并实时把落点行标到当前列表根（listRoot）露出来的最前/最后一行，松手即可排到两端。
    const autoScrollTick = () => {
      // 持续调度：首帧 ev 未就绪只跳过滚动、不可自杀式 return，否则自动滚动失效
      if (!started) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(autoScrollTick);
      const ev = lastMove.ev;
      if (!ev) return;
      // 1.5.0：拖到底部悬浮按钮区（含周边缓冲）时暂停列表自动滚动
      if (isInDropDockZone(ev.clientX, ev.clientY)) return;
      // 0.2.0 修复：自动滚动的滚动容器取「当前光标下方所在的列表」，而非拖拽起点的固定 scroller。
      //   这样从「未分配时段」(左栏) 拖到右侧已展开的时段时，光标落在右栏列表上，
      //   滚动与落点高亮都作用于右栏，不再「死盯着」左栏不动。
      const under = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const tList = under?.closest(".tx-list") as HTMLElement | null;
      const list = tList ? (findScrollableAncestor(tList) ?? tList) : scroller;
        if (list) {
          const r = list.getBoundingClientRect();
          const m = AUTOSCROLL_EDGE_PX; // 边缘触发区高度
          const nearBottom = ev.clientY > r.bottom - m;
          const nearTop = ev.clientY < r.top + m;
          // 0.1.19：光标须「横向」也落在滚动容器内，才滚动/标边行。
          //   拖到左侧导航栏（去改类）时，Y 贴近列表边沿不应误触发滚动/高亮最末行。
          const overX = ev.clientX >= r.left && ev.clientX <= r.right;
          if (overX && (nearBottom || nearTop)) {
          list.scrollTop += nearBottom ? AUTOSCROLL_STEP_PX : -AUTOSCROLL_STEP_PX;
          const rows = tList
            ? (Array.from(tList.querySelectorAll("[data-drag-idx]")) as HTMLElement[]).filter(
                (x) => Number(x.dataset.dragIdx) !== id,
              )
            : [];
          if (rows.length) {
            const edgeId = Number(
              (nearBottom ? rows[rows.length - 1] : rows[0]).dataset.dragIdx,
            );
            const slotEl = under?.closest("[data-slot]") as HTMLElement | null;
            const slot: TimeSlot | "left" =
              (slotEl?.dataset.slot as TimeSlot) ||
              (under?.closest("[data-left-list]") ? "left" : srcSlot);
            overSlotRef.current = slot;
            overIdxRef.current = edgeId;
            overHalfRef.current = nearBottom ? "bottom" : "top";
            setOverSlot(slot);
            setOverIdx(edgeId);
            setOverHalf(nearBottom ? "bottom" : "top");
          }
        }
      }
    };
    const begin = () => {
      if (started) return;
      started = true;
      slotDragRef.current = { id };
      setDragId(id);
      setDragPos({ x: lastMove.x, y: lastMove.y });
      rafId = requestAnimationFrame(autoScrollTick);
      enterDragVisuals();
      // 1.1.3：标记拖拽开始 → 垃圾桶悬浮窗显形
      useTxStore.getState().setDragUI({ active: true });
    };
    const move = (ev: PointerEvent) => {
      lastMove.ev = ev;
      lastMove.x = ev.clientX;
      lastMove.y = ev.clientY;
      if (!started) {
        // 长按期间若移动超过阈值，视为滑动/滚动，取消拖拽
        if (isBeyondThreshold(ev.clientX - startX, ev.clientY - startY)) {
          cleanup();
        }
        return;
      }
      setDragPos({ x: ev.clientX, y: ev.clientY });
      // 1.1.3：拖到垃圾桶悬浮窗 = 最高优先级删除落点（早于跨类别/改时段）。
      // 命中即点亮垃圾桶、清空其它落点，并 return。
      const under = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
      const trashEl = under?.closest("[data-trash]") as HTMLElement | null;
      if (trashEl) {
        useTxStore.getState().setDragUI({ onTrash: true, onFocus: false });
        if (overCatEl) {
          overCatEl.classList.remove("cat-drop-over");
          overCatEl = null;
        }
        overSlotRef.current = null;
        setOverSlot(null);
        overIdxRef.current = null;
        overHalfRef.current = null;
        setOverIdx(null);
        setOverHalf(null);
        return;
      }
      const focusEl = under?.closest("[data-focus-drop]") as HTMLElement | null;
      if (focusEl) {
        useTxStore.getState().setDragUI({ onTrash: false, onFocus: true });
        if (overCatEl) {
          overCatEl.classList.remove("cat-drop-over");
          overCatEl = null;
        }
        overSlotRef.current = null;
        setOverSlot(null);
        overIdxRef.current = null;
        overHalfRef.current = null;
        setOverIdx(null);
        setOverHalf(null);
        return;
      }
      useTxStore.getState().setDragUI({ onTrash: false, onFocus: false });
      // 跨类别：若悬停在左侧分类导航栏（带 data-cat 的 nav-item），高亮它并清空时段指示
      const catEl = under?.closest("[data-cat]") as HTMLElement | null;
      // 0.1.19：仅「原生 next_action（category=next_action 且 parent_id=null）」可在 Next 改类别；
      //   其余在 Next 展示的外来项（project 子项 / waiting / someday 凭 show_in_next 展示）一律不可改类别。
      //   注意：project 子项虽 category=next_action，但 parent_id 有值，必须排除。
      const curTx = slotDragRef.current
        ? items.find((t) => t.id === slotDragRef.current!.id)
        : null;
      const nativeNext = !!curTx && curTx.category === "next_action" && curTx.parent_id === null && !isHabitTx(curTx);
      const foreign = !nativeNext;
      if (catEl && !foreign) {
        const cat = catEl.dataset.cat as string;
        // 0.1.18：Inbox / Next 导航项在拖拽时不高亮（inbox↔类别禁止互转，next 是自家类别）
        if (cat === "inbox" || cat === "next" || cat === "habits") {
          if (overCatEl !== null) {
            overCatEl.classList.remove("cat-drop-over");
            overCatEl = null;
          }
          overSlotRef.current = null;
          setOverSlot(null);
          overIdxRef.current = null;
          overHalfRef.current = null;
          setOverIdx(null);
          setOverHalf(null);
          return;
        }
        if (overCatEl !== catEl) {
          overCatEl?.classList.remove("cat-drop-over");
          catEl.classList.add("cat-drop-over");
          overCatEl = catEl;
        }
        overSlotRef.current = null;
        setOverSlot(null);
        overIdxRef.current = null;
        overHalfRef.current = null;
        setOverIdx(null);
        setOverHalf(null);
        return;
      } else if (overCatEl) {
        overCatEl.classList.remove("cat-drop-over");
        overCatEl = null;
      }
      const h = hit(ev);
      overSlotRef.current = h;
      setOverSlot(h);
      if (!h) {
        // 悬停到空白：清空行级插入指示
        overIdxRef.current = null;
        overHalfRef.current = null;
        setOverIdx(null);
        setOverHalf(null);
        return;
      }
      // 行级精确插入位：仅当“目标栏列表可见”时才显示——
      // 左栏常驻可见；三个时段中只有“已展开”那一个可见；其余两个收起的文件夹只高亮整列。
      const targetVisible = h === "left" || h === openSlot;
      if (targetVisible) {
        // 0.1.19：按当前悬停的栏（h）取对应列表容器作为落点回退根，
        //   避免拖到右栏时段仍回退到左栏而误亮左栏绿线。
        let targetList: HTMLElement | null = null;
        if (h === "left") {
          targetList = document.querySelector("[data-left-list] .tx-list") as HTMLElement | null;
        } else {
          targetList = document.querySelector(`[data-slot="${h}"] .tx-list`) as HTMLElement | null;
        }
        const { rowId, half } = rowHalf(ev, targetList);
        overIdxRef.current = rowId;
        overHalfRef.current = half;
        setOverIdx(rowId);
        setOverHalf(half);
      } else {
        overIdxRef.current = null;
        overHalfRef.current = null;
        setOverIdx(null);
        setOverHalf(null);
      }
    };
    const up = (ev: PointerEvent) => {
      if (started && slotDragRef.current) {
        justDraggedRef.current = true;
        const did = slotDragRef.current.id;
        const upUnder = document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null;
        // 1.1.3：松手在垃圾桶 = 删除（最高优先级，早于跨类别/改时段）
        if (upUnder?.closest("[data-trash]")) {
          ev.preventDefault();
          handleTrash(did);
          cleanup();
          return;
        }
        if (upUnder?.closest("[data-focus-drop]")) {
          ev.preventDefault();
          const added = addToFocusList(did);
          showToast(added ? "已加入最小启动" : "已在最小启动中");
          cleanup();
          return;
        }
        const catEl = upUnder?.closest("[data-cat]") as HTMLElement | null;
        if (catEl) {
          ev.preventDefault();
          const cat = catEl.dataset.cat as string;
          // 0.1.18：inbox/Next 导航无操作；其余类别改类别并离开 Next 上下文。
          //   仅「原生 next_action（无父、且非他人父项）」可改类别；project 子项等外来项一律不改。
          if (cat !== "inbox" && cat !== "next" && cat !== "habits") {
            const tx = active.find((t) => t.id === did);
            if (tx && isHabitTx(tx)) {
              showToast("习惯无法改分类");
            } else if (
              tx &&
              tx.category === "next_action" &&
              tx.parent_id === null &&
              !active.some((c) => c.parent_id === did)
            ) {
              const c = CAT_MAP[cat];
              // 离开 Next 上下文：清 parent_id、重置 time_slot、并确保 show_in_next=0（防止外来项残留 Next）
              if (c) updateTx(did, { category: c, clear_parent: true, time_slot: "none", show_in_next: false });
            } else if (tx) {
              showToast("非 Next 事务请回原分类移动");
            }
          }
        } else {
          // 所见即所得：优先消费 move 阶段当前高亮的栏与行（overSlotRef / overIdxRef / overHalfRef），
          // 仅当预览落点尚未产生时才按松手坐标重新采样兜底，消除松手瞬间手抖导致的错位。
          const h = overSlotRef.current ?? hit(ev);
          if (h && h !== srcSlot) {
            // 跨栏：改分配时段（拖到左栏 = 取消分配），并支持精确插入位置。
            const dst = h === "left" ? "none" : h;
            const dstIds = listIdsOf(h); // 目标栏当前顺序（不含被拖项）
            const targetVisible = h === "left" || h === openSlot;
            let insertAt = dstIds.length; // 默认追加末尾（收起的文件夹无精确位置）
            if (targetVisible) {
              let hitId = overIdxRef.current;
              let half: "top" | "bottom" = overHalfRef.current ?? "top";
              if (hitId == null) {
                const tList = h === "left"
                  ? (document.querySelector("[data-left-list] .tx-list") as HTMLElement | null)
                  : (document.querySelector(`[data-slot="${h}"] .tx-list`) as HTMLElement | null);
                const rh = rowHalf(ev, tList);
                hitId = rh.rowId;
                half = rh.half;
              }
              if (hitId != null) {
                const ti = dstIds.indexOf(hitId);
                if (ti !== -1) insertAt = half === "top" ? ti : ti + 1;
              }
            }
            // 重组四栏全局顺序：源栏移除被拖项，目标栏 insertAt 处插入；reorder 按数组位置重写 order_index
            const slotsOrder: (TimeSlot | "left")[] = ["left", "morning", "noon", "evening"];
            const global: number[] = [];
            for (const s of slotsOrder) {
              let arr = listIdsOf(s);
              if (s === srcSlot) arr = arr.filter((x) => x !== did);
              if (s === h) {
                arr = [...arr];
                arr.splice(insertAt, 0, did);
              }
              global.push(...arr);
            }
            updateTx(did, { time_slot: dst });
            reorderNext(global);
          } else if (h && h === srcSlot) {
            // 同栏内：所见即所得，优先消费 move 阶段当前高亮的预览落点，避免松手瞬间重采样跳行。
            let oId = overIdxRef.current;
            let half: "top" | "bottom" = overHalfRef.current ?? "top";
            if (oId == null) {
              const tList = srcSlot === "left"
                ? (document.querySelector("[data-left-list] .tx-list") as HTMLElement | null)
                : (document.querySelector(`[data-slot="${srcSlot}"] .tx-list`) as HTMLElement | null);
              const rh = rowHalf(ev, tList);
              oId = rh.rowId;
              half = rh.half;
            }
            const listIds = listIdsOf(srcSlot);
            const cur = listIds.indexOf(did);
            const oi = oId != null ? listIds.indexOf(oId) : -1;
            if (cur !== -1 && oi !== -1 && cur !== oi && oId != null) {
              const next = [...listIds];
              const [mm] = next.splice(cur, 1);
              // 移除被拖项后，目标行在新数组中的下标 tIdx；top=插到目标前，bottom=插到目标后
              let tIdx = next.indexOf(oId);
              if (tIdx === -1) tIdx = next.length;
              next.splice(half === "top" ? tIdx : tIdx + 1, 0, mm);
              // 重组四栏拼接的全局有序 id，reorder 按数组顺序重写 order_index
              const global = [
                ...(srcSlot === "left" ? next : listIdsOf("left")),
                ...(srcSlot === "morning" ? next : listIdsOf("morning")),
                ...(srcSlot === "noon" ? next : listIdsOf("noon")),
                ...(srcSlot === "evening" ? next : listIdsOf("evening")),
              ];
              reorderNext(global);
            }
          }
        }
      }
      cleanup();
    };
    const cleanup = () => {
      if (timer != null) {
        clearTimeout(timer);
        timer = null;
      }
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      started = false;
      lastMove.ev = null;
      if (overCatEl) {
        overCatEl.classList.remove("cat-drop-over");
        overCatEl = null;
      }
      overSlotRef.current = null;
      overIdxRef.current = null;
      overHalfRef.current = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cleanup);
      slotDragRef.current = null;
      setDragId(null);
      setOverSlot(null);
      setOverIdx(null);
      setOverHalf(null);
      setDragPos(null);
      exitDragVisuals();
      // 1.1.3：复位拖拽 UI 态 → 垃圾桶与最小启动悬浮窗隐藏
      useTxStore.getState().setDragUI({ active: false, onTrash: false, onFocus: false });
    };

    timer = window.setTimeout(begin, LONG_PRESS_MS);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cleanup);
  }

  // 0.1.20：原 NextRow 函数组件已收敛为共享 TxRow（见 ./TxRow）。
  // 拖拽接线(startSlotDrag) 与行 className 组合仍在此处按 Next 规则生成，行为零改动。

  const slotTotal = SLOTS.reduce((s, sl) => s + slotItems[sl].length, 0);
  const activeSlot: TimeSlot = openSlot && openSlot !== "none" ? openSlot : "morning";
  const otherSlots = SLOTS.filter((s) => s !== activeSlot);

  // 拖拽浮层要显示的事务（仅拖动中）
  const dragTx = dragId != null ? items.find((t) => t.id === dragId) ?? null : null;

  const openRow = (t: Transaction) => {
    if (isHabitTx(t)) setDetailHabitId(t.id);
    else setEditing(t);
  };

  const detailHabit = detailHabitId != null
    ? active.find((x) => x.id === detailHabitId) ?? null
    : null;

  const renderTxRow = (t: Transaction) => (
    <TxRow
      key={t.id}
      tx={t}
      className={
        "tx-item next-row draggable-row" +
        (t.status === "completed" ? " done" : "") +
        (t.priority != null ? ` pri-row-${t.priority}` : "") +
        (dragId === t.id ? " dragging" : "") +
        (overIdx === t.id && dragId !== t.id
          ? ` drag-over ${overHalf === "bottom" ? "drag-over-bottom" : "drag-over-top"}`
          : "") +
        (selMode && selected.has(t.id) ? " selected" : "")
      }
      rowProps={{
        "data-drag-idx": t.id,
        "data-tx-row-body": "",
        tabIndex: 0,
        role: "button",
        "aria-label": t.title,
        title: selMode ? "点击整行选中/取消" : "单击编辑，长按拖拽，Ctrl+点击多选",
        onPointerDown: (e) => startSlotDrag(e, t.id),
        onClick: (e) => {
          if (justDraggedRef.current) {
            justDraggedRef.current = false;
            return;
          }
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
          openRow(t);
        },
        onKeyDown: (e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (selMode) toggleSel(t.id);
            else openRow(t);
          }
        },
      }}
      gutter={selMode ? "sel" : "done"}
      selected={selected.has(t.id)}
      onToggleSelect={() => toggleSel(t.id)}
      done={t.status === "completed"}
      onToggleDone={() => toggleComplete(t.id)}
      showMeta
      showSource
      onDeferDeadline={
        !selMode && dragId == null && canDeferToTomorrow(t)
          ? () => void handleDeferToTomorrow(t)
          : undefined
      }
      expandedNoteId={expandedNoteId}
      setExpandedNoteId={setExpandedNoteId}
      actions={renderRowActions(t)}
      motionLayout={dragId == null ? "position" : false}
    />
  );

  return (
    <section className="view next-view">
      <ViewHeader
        title="Next Actions"
        count={left.length + slotTotal}
        onCreate={() => setAdding(true)}
        className="next-header"
      >
        <ListToolbar
          iconOnly
          showSelectToggle={false}
          showBatchBar={false}
          leadingExtra={
            <button
              type="button"
              className={`icon-btn ${focusOpen ? "active" : ""}`}
              onClick={() => {
                if (focusOpen) {
                  void invoke("close_focus_window").catch(() => {});
                } else {
                  void invoke("open_focus_window").catch((e) =>
                    showToast("最小启动窗口打开失败：" + String(e)),
                  );
                }
              }}
              title="最小启动"
              aria-label="最小启动"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
              </svg>
            </button>
          }
          selMode={selMode}
          selectedCount={selected.size}
          onToggleSelMode={toggleSelModeLocal}
          showClean={false}
          cleanDisabled={cleanCount === 0}
          onClean={cleanCompleted}
          onSort={applySort}
          onMove={moveTo}
          selectAllTitle="仅选中未分配时段的事务"
          onSelectAll={selectAll}
          onClearSel={() => {
            clearSel();
            setSelMode(false);
          }}
          onBatchDelete={batchDelete}
        />
      </ViewHeader>

      <div className="next-split" ref={containerRef}>
        <section className={`next-left ${overSlot === "left" ? "drop-over" : ""}`} data-left-list>
          <div className="next-panel-head">
            <span>未分配</span>
            <span className="next-panel-cnt">{left.length}</span>
            <span className="next-panel-note">可直接勾选</span>
          </div>
          <ul className="tx-list">
            <AnimatePresence initial={false}>
              {left.map(renderTxRow)}
            </AnimatePresence>
            {left.length === 0 && <li className="next-empty muted">暂无未分配事务</li>}
          </ul>
        </section>

        <section className="next-right">
          {/* 主展开时段：占满右栏剩余高度 */}
          <div
            className={`next-slot-main slot-${activeSlot} ${overSlot === activeSlot ? "drop-over" : ""}`}
            data-slot={activeSlot}
          >
            <div className="next-panel-head">
              {SLOT_ICONS[activeSlot as Exclude<TimeSlot, "none">]}
              <span>{TIME_SLOT_LABELS[activeSlot]}</span>
              <span className="next-panel-cnt">{slotItems[activeSlot].length}</span>
              {selMode ? (
                <button
                  type="button"
                  className="btn-ghost slot-selectall"
                  onClick={() => selectSlot(activeSlot)}
                  disabled={slotItems[activeSlot].length === 0}
                >
                  全选
                </button>
              ) : (
                <span className="next-panel-note num">{slotRangeText(activeSlot, slotBounds)}</span>
              )}
            </div>
            <motion.ul
              key={activeSlot}
              className="tx-list"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={SLOT_FADE_TRANSITION}
            >
              <AnimatePresence initial={false}>
                {slotItems[activeSlot].map(renderTxRow)}
              </AnimatePresence>
            </motion.ul>
          </div>

          {/* 另两个时段：并排缩略卡，点击切换为主区，支持直接拖入 */}
          <div className="next-mini-pair">
            {otherSlots.map((slot) => {
              const list = slotItems[slot];
              return (
                <div
                  key={slot}
                  role="button"
                  tabIndex={0}
                  className={`next-mini-card slot-${slot} ${overSlot === slot ? "drop-over" : ""}`}
                  data-slot={slot}
                  onClick={() => setOpenSlot(slot)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setOpenSlot(slot);
                    }
                  }}
                  title={`点击展开「${TIME_SLOT_LABELS[slot]}」`}
                >
                  <div className="next-panel-head">
                    {SLOT_ICONS[slot as Exclude<TimeSlot, "none">]}
                    <span>{TIME_SLOT_LABELS[slot]}</span>
                    <span className="next-panel-cnt">{list.length}</span>
                  </div>
                  <div className="next-mini-list">
                    {list.slice(0, 3).map((t) => (
                      <div
                        key={t.id}
                        className={`next-mini-row ${t.status === "completed" ? "done" : ""}`}
                      >
                        {t.title}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <AnimatePresence>
        {selMode && (
          <BatchBar
            key="batch-bar"
            count={selected.size}
            onSelectAll={selectAll}
            selectAllTitle="仅选中未分配时段的事务"
            onCancel={() => {
              clearSel();
              setSelMode(false);
            }}
            onMove={moveTo}
            onDelete={batchDelete}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {editing && (
          <EditModal
            key="edit"
            tx={editing}
            onClose={() => setEditing(null)}
            fromNext={true}
            hideCategory={!(editing.category === "next_action" && editing.parent_id === null)}
          />
        )}
        {detailHabit && (
          <HabitDetailModal
            key="habit-detail"
            habit={detailHabit}
            history={history}
            onClose={() => setDetailHabitId(null)}
            onEdit={() => {
              setEditingHabit(detailHabit);
              setDetailHabitId(null);
            }}
          />
        )}
        {editingHabit && (
          <HabitFormModal
            key="habit-form"
            habit={editingHabit}
            onClose={() => setEditingHabit(null)}
          />
        )}
        {adding && (
          <AddModal key="add" category="next_action" onClose={() => setAdding(false)} />
        )}
      </AnimatePresence>

      <DragGhost tx={dragTx} pos={dragPos} />
    </section>
  );
}
