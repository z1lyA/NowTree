import { Fragment, useCallback, useEffect, useMemo, useState, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { appDataDir, join } from "@tauri-apps/api/path";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import InboxView from "./components/InboxView";
import CategoryListView from "./components/CategoryListView";
import ProjectListView from "./components/ProjectListView";
import NextView from "./components/NextView";
import HabitsView from "./components/HabitsView";
import DatesView from "./components/DatesView";
import StatsView from "./components/StatsView";
import { NAV_ICONS, type NavIconKey } from "./components/navIcons";
import EucalyptusTree from "./components/EucalyptusTree";
import TitleBar from "./components/TitleBar";
import HistoryModal from "./components/HistoryModal";
import ForestModal from "./components/stats/ForestModal";
import TrashDrop from "./components/TrashDrop";
import NextDrop from "./components/NextDrop";
import FocusDrop from "./components/FocusDrop";
import ShortcutsModal from "./components/ShortcutsModal";
import ThemeModal from "./components/ThemeModal";
import DataModal from "./components/DataModal";
import SettingsModal from "./components/SettingsModal";
import UpdateModal from "./components/UpdateModal";
import ConfirmModal from "./components/common/ConfirmModal";
import { useTxStore } from "./store/useTxStore";
import { useCountdownStore } from "./store/useCountdownStore";
import type { TimeSlot } from "./types/transaction";
import { CATEGORIES, CATEGORY_META } from "./types/transaction";
import { useToast } from "./hooks/useToast";
import { useTheme } from "./hooks/useTheme";
import { useShell } from "./hooks/useShell";
import { useWeeklyReview } from "./hooks/useWeeklyReview";
import { useDailyDigest } from "./hooks/useDailyDigest";
import { useClockSlot } from "./hooks/useClockSlot";
import { resetStaleReminderMarksOnce } from "./utils/reminderMarks";
import { isHabitDueToday, isHabitTx } from "./services/habitService";
import { mergeRows } from "./services/statsService";
import {
  ambientSceneOfSlot,
  formatTreeTooltip,
  hasCompletedInClockSlot,
  summarizeMonthTree,
} from "./services/treeService";
import { saveFocusIds } from "./utils/focusList";
import { decideGlobalKey, shouldTriggerUndoToast, snapshotFocus } from "./utils/globalKeys";
import { checkForUpdate, openReleasesPage } from "./services/updateCheck";
import type { AvailableUpdate } from "./services/updateCheck";
import {
  useReminderScan,
  useReminderScheduler,
  useDayRollover,
  useToastSubscription,
} from "./hooks/useLifecycle";

// 侧边栏导航 key。
// inbox → InboxView；project → 专用 ProjectListView（树状）；habits → 习惯视图；next/waiting/someday → 通用列表。
type ViewKey = NavIconKey;

// 侧边栏导航项：inbox 固定；四类从 CATEGORY_META 派生；回顾组为 Habits / Dates / Stats。
const NAV: { key: ViewKey; label: string }[] = [
  { key: "inbox", label: "Inbox" },
  ...CATEGORIES.map((c) => ({
    key: (c === "next_action" ? "next" : c) as ViewKey,
    label: CATEGORY_META[c].navLabel,
  })),
  { key: "habits", label: "Habits" },
  { key: "dates", label: "Dates" },
  { key: "stats", label: "Stats" },
];

export default function App() {
  const [view, setView] = useState<ViewKey>("inbox");
  // 1.5.0 / 1.7.0：点击侧栏月度树弹出「林子」画廊弹窗；选中某月树时跳到 Stats「月度」页对应月
  const [forestOpen, setForestOpen] = useState(false);
  const [treeMonthRequest, setTreeMonthRequest] = useState<{ monthKey: string; seq: number } | null>(null);
  // 0.1.19：记住 Next 视图当前展开的时段，切走再切回时恢复（默认「早」，不重置）
  const [openSlot, setOpenSlot] = useState<TimeSlot | null>("morning");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // 0.1.13：快捷键弹窗 / 开机自启动开关 / 操作提示 toast
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  // 0.1.20：主题弹窗 / 数据管理弹窗
  const [themeOpen, setThemeOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  // 0.2.0：设置弹窗（聚合所有开关类设置：开机自启动 / 勾选提示音…）
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 1.1.7：检查更新。只有真发现新版本才挂弹窗；checkingUpdate 用来挡重复点击。
  const [updateFound, setUpdateFound] = useState<AvailableUpdate | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  // 1.3.0：最小启动悬浮窗开关状态（由 Rust 窗口状态同步）
  const [focusOpen, setFocusOpen] = useState(false);
  // 1.1.5：数据就绪标记——每日摘要卡要等 active 读完再判断，避免误显示「暂无安排」。
  // 原「今日」启动弹窗已由右下角每日摘要卡接管（见 useDailyDigest），不再有自动弹窗。
  const [dataReady, setDataReady] = useState(false);
  // C11 修复：运行时计算真实 SQLite 文件路径，替代原硬编码（含未替换占位符「你」）。
  // 适配不同用户名 / 系统，浏览器预览环境则提示数据仅存内存。
  const [dbPath, setDbPath] = useState<string>("");
  const menuRef = useRef<HTMLDivElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const loadActive = useTxStore((s) => s.loadActive);
  const loadInbox = useTxStore((s) => s.loadInbox);
  const loadHistory = useTxStore((s) => s.loadHistory);
  const loadCountdowns = useCountdownStore((s) => s.loadCountdowns);
  const countdowns = useCountdownStore((s) => s.items);
  const checkCountdownReminders = useCountdownStore((s) => s.checkCountdownReminders);
  const checkReminders = useTxStore((s) => s.checkReminders);
  const checkAllReminders = useCallback(() => {
    void checkReminders();
    void checkCountdownReminders();
  }, [checkReminders, checkCountdownReminders]);
  const rolloverDay = useTxStore((s) => s.rolloverDay);
  const todayKey = useTxStore((s) => s.todayKey);
  const inbox = useTxStore((s) => s.inbox);
  const active = useTxStore((s) => s.active);
  const history = useTxStore((s) => s.history);
  const treePulseKey = useTxStore((s) => s.treePulseKey);
  const treeAmbientPulseKey = useTxStore((s) => s.treeAmbientPulseKey);

  // 1.5.0 / 1.7.0：侧栏光学云团尤加利树数据（以 todayKey + 实时时钟时段驱动，无常驻高频轮询）
  const { slot: clockSlot, bounds: slotBounds } = useClockSlot();
  const treeRows = useMemo(() => mergeRows(history, active, inbox), [history, active, inbox]);
  const currentMonthKey = todayKey.slice(0, 7);
  const monthlyTree = useMemo(() => {
    const d = new Date(`${todayKey}T12:00:00`);
    return summarizeMonthTree(treeRows, currentMonthKey, d);
  }, [treeRows, currentMonthKey, todayKey]);
  const ambientActive = useMemo(
    () => hasCompletedInClockSlot(treeRows, todayKey, clockSlot, slotBounds),
    [treeRows, todayKey, clockSlot, slotBounds],
  );
  const ambientScene = ambientSceneOfSlot(clockSlot);
  const treeTooltip = formatTreeTooltip(monthlyTree, { active: ambientActive, slot: clockSlot });

  const navCounts = useMemo<Record<ViewKey, number>>(() => {
    let next = 0;
    let project = 0;
    let waiting = 0;
    let someday = 0;
    let habits = 0;
    for (const t of active) {
      if (isHabitTx(t)) habits++;
      if (isHabitDueToday(t, todayKey) && ((t.category === "next_action" && t.parent_id === null) || t.show_in_next)) {
        next++;
      }
      if (t.parent_id !== null) continue;
      if (t.category === "project") project++;
      else if (t.category === "waiting") waiting++;
      else if (t.category === "someday") someday++;
    }
    return { inbox: inbox.length, next, project, waiting, someday, habits, dates: 0, stats: 0 };
  }, [inbox.length, active, todayKey]);

  // 0.1.19：toast / 主题 / 提醒扫描 / 跨零点自动更新 抽离为独立 hook，降低 App 体积。
  const { toast, toastAction, showToast, dismissToast } = useToast();
  const { theme, chooseTheme } = useTheme();
  useReminderScan(checkAllReminders);
  // 1.1.5 / 1.8.0：精确到点的提醒调度（Rust 定时 + 前端兜底），同时涵盖事务提醒与倒数日提前提醒。
  useReminderScheduler(checkAllReminders, active, countdowns);
  useDayRollover(rolloverDay);
  useToastSubscription(showToast);
  // 1.1.5：Inbox 每周回顾 + 每日摘要卡（两者都走右下角自定义提醒窗口）
  useWeeklyReview(inbox.length);
  useDailyDigest(dataReady);

  // 挂载：预拉取 active 与 inbox（每周回顾需要条数、每日摘要需要清单），完成后再标记就绪。
  // 1.1.5：先做一次性的提醒标记清理——早期开发构建在「建窗死锁」前就写了「今天已推送」，
  // 若不清掉，修复版当天会看不到每日摘要卡（详见 utils/reminderMarks.ts）。
  useEffect(() => {
    resetStaleReminderMarksOnce();
    let cancelled = false;
    (async () => {
      await loadActive();
      await loadInbox();
      await loadHistory();
      await loadCountdowns();
      if (!cancelled) setDataReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadActive, loadInbox, loadHistory, loadCountdowns]);

  // 1.1.5：右下角提醒窗口的回写 / 跳转（两窗口通过事件协作）。
  //   nowtree:data-changed   —— 弹窗里「完成 / 稍后」已写库，主窗口刷新列表；
  //   nowtree:open-view      —— 每周回顾「去整理」→ 切到 Inbox；
  //   nowtree:reminder-due   —— Rust 精确定时到点，触发一次提醒扫描。
  useEffect(() => {
    let unDataChanged: (() => void) | undefined;
    let unOpenView: (() => void) | undefined;
    let unReminderDue: (() => void) | undefined;
    let unFocusState: (() => void) | undefined;
    let unFocusComplete: (() => void) | undefined;
    (async () => {
      try {
        const open = await invoke<boolean>("is_focus_window_open");
        setFocusOpen(open);
        // 1.5.1：启动时最小启动窗未打开（如上次直接退出程序未收到关窗事件），兜底清掉残留列表
        if (!open) saveFocusIds([]);
        unDataChanged = await listen("nowtree:data-changed", () => {
          void loadActive();
          void loadInbox();
          void loadHistory();
          void loadCountdowns();
        });
        unOpenView = await listen<string>("nowtree:open-view", (e) => {
          if (e.payload === "inbox") {
            setTreeMonthRequest(null);
            setView("inbox");
          }
        });
        unReminderDue = await listen("nowtree:reminder-due", () => {
          checkAllReminders();
        });
        unFocusState = await listen<boolean>("nowtree:focus-window-state", (e) => {
          const open = Boolean(e.payload);
          setFocusOpen(open);
          if (!open) saveFocusIds([]);
        });
        unFocusComplete = await listen<number>("nowtree:focus-complete", (e) => {
          void useTxStore.getState().toggleComplete(e.payload).then(() => {
            void emit("nowtree:data-changed").catch(() => {});
          });
        });
      } catch {
        /* 非 Tauri 环境（浏览器预览）忽略 */
      }
    })();
    return () => {
      unDataChanged?.();
      unOpenView?.();
      unReminderDue?.();
      unFocusState?.();
      unFocusComplete?.();
    };
  }, [loadActive, loadInbox, loadHistory, loadCountdowns, checkAllReminders]);

  // C11 修复：挂载时解析真实数据文件绝对路径（依赖 Tauri 的 appDataDir，
  // 由 identifier 决定，不随用户名/系统写死）。浏览器预览环境给出内存提示。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
          const dir = await appDataDir();
          const full = await join(dir, "nowtree.sqlite");
          if (!cancelled) setDbPath(full);
        } else {
          if (!cancelled)
            setDbPath("（浏览器预览模式：数据仅存于内存，不写入文件）");
        }
      } catch {
        if (!cancelled) setDbPath("（无法读取数据文件路径）");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 0.2.0：后端拦截 X 关闭后 emit "window-close-requested" 的监听、关闭确认逻辑、
  // 自启动 / 提示音读取、以及导入导出 / 清空 / 自启动 / 提示音 / 窗口关闭等操作，
  // 已统一收口到 useShell（见下方 isDev 之后调用）。

  // 0.1.13：点击左下角菜单外部区域自动关闭菜单
  useEffect(() => {
    if (!menuOpen) return;
    const handle = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current && !menuRef.current.contains(target) &&
        menuBtnRef.current && !menuBtnRef.current.contains(target)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handle);
    return () => document.removeEventListener("pointerdown", handle);
  }, [menuOpen]);

  // 当前是否处于开发模式（tauri dev / Vite dev server）。
  // release 版本该值为 false，前端内嵌在 exe 中；dev 版本为 true，依赖 localhost:1420。
  const isDev = import.meta.env.DEV;

  // C9：外壳操作（导入导出 / 清空 / 自启动 / 提示音 / 窗口关闭）收口到 useShell，
  // 避免 App 直接散落 invoke / localStorage / 窗口事件监听。
  const shell = useShell({
    showToast,
    loadActive,
    loadInbox,
    loadHistory,
    loadCountdowns,
    isDev,
    setDataOpen,
    // 1.1.0：关闭确认弹出前先收起其他覆盖层，确保关闭确认始终置顶
    dismissOverlays: () => {
      setSettingsOpen(false);
      setDataOpen(false);
      setHistoryOpen(false);
      setForestOpen(false);
      setShortcutsOpen(false);
      setThemeOpen(false);
    },
  });

  // 快捷键：1-7 切换视图；Enter 打开当前视图的加号（nowtree:quick-add 由各视图监听）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      // Ctrl+Z / Cmd+Z：存在「撤销」动作提示条且非文本输入/无弹窗时触发撤销
      if (toastAction?.label === "撤销" && shouldTriggerUndoToast(e, snapshotFocus(document))) {
        e.preventDefault();
        const action = toastAction;
        dismissToast();
        action.onClick();
        return;
      }
      // 2.0：焦点仲裁收敛到 utils/globalKeys（含聚焦事务行时 Enter 不触发快速新建）
      const decision = decideGlobalKey(e.key, snapshotFocus(document));
      if (decision !== "shortcut") {
        if (decision === "blocked-suppress-click") e.preventDefault();
        return;
      }

      const map: Record<string, ViewKey> = {
        "1": "inbox",
        "2": "next",
        "3": "project",
        "4": "waiting",
        "5": "someday",
        "6": "habits",
        "7": "dates",
        "8": "stats",
      };
      const v = map[e.key];
      if (v) {
        setTreeMonthRequest(null);
        setView(v);
        // 0.2.0：数字键切换视图后，把当前焦点（鼠标点过的 nav-item）失焦，
        // 避免浏览器因键盘操作点亮 :focus-visible 环、残留绿框。
        if (el && el !== document.body) el.blur();
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent("nowtree:quick-add"));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toastAction, dismissToast]);

  // 1.1.7：菜单「检查更新」。结果用 toast 报——「已是最新」弹个窗属于打扰，
  // 只有真发现新版本才挂 UpdateModal。
  async function handleCheckUpdate() {
    setMenuOpen(false);
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    showToast("正在检查更新…");
    const res = await checkForUpdate();
    setCheckingUpdate(false);

    if (res.kind === "unsupported") {
      showToast("浏览器预览环境没有更新后端，请在安装版里检查");
    } else if (res.kind === "latest") {
      showToast(`已是最新版本 v${res.currentVersion}`);
    } else if (res.kind === "failed") {
      // 失败时把「打开发布页」直接挂在 toast 上：软件连不上、浏览器却能打开是最常见的失败形态，
      // 不给出口的话用户只能自己去搜发布页。useToast 带动作会停留 5 秒，够点。
      showToast(res.message, {
        label: "打开发布页",
        onClick: () => void openReleasesPage(),
      });
    } else {
      setUpdateFound(res.available);
    }
  }

  return (
    <div className="app-shell" data-tauri-drag-region>
      <aside className="sidebar">
        <div className="brand" data-tauri-drag-region>
          <svg
            className="brand-mark"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            aria-hidden="true"
          >
            <rect x="2" y="2" width="20" height="20" rx="6" fill="currentColor" opacity="0.18" />
            <path
              d="M12 18V8.5M12 12c-2.2 0-3.8-1.4-4-3.3 2.1-.1 3.7 1.1 4 3.3zM12 10.2c2.1 0 3.7-1.4 3.9-3.2-2-.1-3.6 1-3.9 3.2z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>NowTree</span>
        </div>
        <nav className="nav">
          {NAV.map((n) => (
            <Fragment key={n.key}>
            {/* 1.4.0：「事务」与「回顾」两组之间只用一条细线分隔，不写组标题 */}
            {n.key === "habits" && <div className="nav-sep" aria-hidden="true" />}
            <a
              data-cat={n.key}
              className={`nav-item ${view === n.key ? "active" : ""}`}
              href="#"
              onClick={(e) => {
                e.preventDefault();
                setTreeMonthRequest(null);
                setView(n.key);
              }}
              onKeyDown={(e) => {
                if (e.key === " ") {
                  e.preventDefault();
                  setTreeMonthRequest(null);
                  setView(n.key);
                }
              }}
            >
              {NAV_ICONS[n.key]}
              <span>{n.label}</span>
              {n.key !== "stats" && n.key !== "dates" && (
                <span className="nav-count">{navCounts[n.key]}</span>
              )}
            </a>
            </Fragment>
          ))}
        </nav>

        {/* 1.7.0：侧栏底部玻璃树坞（ADR-0002 生长口径 + ADR-0003 氛围与摇曳；点击打开「林子」弹窗） */}
        <button
          type="button"
          className="sidebar-tree"
          title={treeTooltip}
          aria-label={`${treeTooltip}（点击打开林子）`}
          onClick={(e) => {
            setForestOpen(true);
            e.currentTarget.blur();
          }}
        >
          <EucalyptusTree
            growth={monthlyTree.growth}
            doneCount={monthlyTree.doneCount}
            ambientSlot={clockSlot}
            showAmbient={ambientActive}
            pulseKey={treePulseKey}
            ambientPulseKey={treeAmbientPulseKey}
            width={168}
            height={126}
            ariaLabel={treeTooltip}
          />
          <span className="tree-dock-cap">
            {ambientActive && (
              <span
                className={`tree-dock-dot tree-dock-dot--${ambientScene}`}
                aria-hidden="true"
              />
            )}
            <span>
              {currentMonthKey.slice(5, 7)}月 · {monthlyTree.activeDays}天活跃
            </span>
          </span>
        </button>

        {/* 左下角：版本 + 更多菜单（历史 / 主题 / 设置 / 更新） */}
        <div className="sidebar-foot">
          <span className="num">v1.7.2</span>
          <div className="side-drop">
            <button
              ref={menuBtnRef}
              className="side-drop-btn"
              onClick={() => setMenuOpen((v) => !v)}
              title="设置与更多"
              aria-label="设置与更多"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>
        </div>
      </aside>
      {/* 1.3.0：移出带 backdrop-filter + overflow-x:hidden 的 sidebar，避免固定定位弹窗被右侧裁切 */}
      {menuOpen && (
        <div ref={menuRef} className="side-menu">
          <button
            className="side-menu-item"
            onClick={() => {
              setHistoryOpen(true);
              setMenuOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>历史</span>
          </button>
          <button
            className="side-menu-item"
            onClick={() => {
              setShortcutsOpen(true);
              setMenuOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 15h8" />
            </svg>
            <span>快捷键</span>
          </button>
          <div className="side-menu-sep" />
          <button
            className="side-menu-item"
            onClick={() => {
              setThemeOpen(true);
              setMenuOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <circle cx="9" cy="10" r="1" />
              <circle cx="15" cy="10" r="1" />
              <circle cx="12" cy="15" r="1" />
            </svg>
            <span>主题</span>
          </button>
          <button
            className="side-menu-item"
            onClick={() => {
              setDataOpen(true);
              setMenuOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <ellipse cx="12" cy="6" rx="8" ry="3" />
              <path d="M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
            </svg>
            <span>数据管理</span>
          </button>
          <button
            className="side-menu-item"
            onClick={() => {
              setSettingsOpen(true);
              setMenuOpen(false);
            }}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
            <span>设置</span>
          </button>
          <button
            className="side-menu-item"
            onClick={() => void handleCheckUpdate()}
            disabled={checkingUpdate}
            title="从 GitHub 检查是否有新版本"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8" />
              <path d="M3 21v-5h5M21 3v5h-5" />
            </svg>
            <span>检查更新</span>
          </button>
          <div className="side-menu-sep" />
          <div className="side-menu-version">v1.7.2 · 本地 SQLite</div>
          <div className="side-menu-motto">种一棵树最好的时间是十年前，其次是现在</div>
        </div>
      )}
      <div className="main-shell">
        <TitleBar />
        <main className="content">
          <motion.div
            key={view}
            className="view-stage"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          >
            {view === "inbox" && <InboxView />}
            {view === "next" && (
              <NextView openSlot={openSlot} setOpenSlot={setOpenSlot} focusOpen={focusOpen} />
            )}
            {view === "project" && <ProjectListView />}
            {view === "waiting" && <CategoryListView category="waiting" />}
            {view === "someday" && <CategoryListView category="someday" />}
            {view === "habits" && <HabitsView />}
            {view === "dates" && <DatesView />}
            {view === "stats" && <StatsView treeMonthRequest={treeMonthRequest} />}
          </motion.div>
        </main>
      </div>

      <AnimatePresence>
        {historyOpen && <HistoryModal key="history" onClose={() => setHistoryOpen(false)} />}
        {forestOpen && (
          <ForestModal
            key="forest"
            rows={treeRows}
            todayKey={todayKey}
            ambientActive={ambientActive}
            ambientSlot={clockSlot}
            onSelectMonth={(mk) => {
              setForestOpen(false);
              setView("stats");
              setTreeMonthRequest((prev) => ({
                monthKey: mk,
                seq: (prev?.seq ?? 0) + 1,
              }));
            }}
            onClose={() => setForestOpen(false)}
          />
        )}
        {shortcutsOpen && <ShortcutsModal key="shortcuts" onClose={() => setShortcutsOpen(false)} />}
        {themeOpen && (
          <ThemeModal
            key="theme"
            theme={theme}
            onChoose={chooseTheme}
            onClose={() => setThemeOpen(false)}
          />
        )}
        {dataOpen && (
          <DataModal
            key="data"
            onExport={shell.handleExport}
            onImport={shell.handleImport}
            onReset={() => shell.setResetConfirmOpen(true)}
            onClose={() => setDataOpen(false)}
          />
        )}
        {shell.resetConfirmOpen && (
          <ConfirmModal
            key="reset-confirm"
            title="确认清空所有数据"
            message={
              <div className="close-confirm">
                <p className="close-confirm-tip">
                  此操作将<strong>永久删除所有事务以及所有倒数日</strong>，包括 Inbox、Next Actions、Projects、Waiting、Someday、历史记录和 Dates 中的内容。
                </p>
                <p className="muted close-confirm-tip">
                  删除后无法恢复；若还需要保留记录，请先导出备份。
                </p>
                <p className="muted close-confirm-db">
                  数据文件位置：{dbPath || "…"}
                </p>
              </div>
            }
            confirmLabel="确认清空"
            tone="danger"
            onCancel={() => shell.setResetConfirmOpen(false)}
            onConfirm={shell.confirmReset}
          />
        )}
        {shell.importMeta && (
          <ConfirmModal
            key="import-confirm"
            title="确认导入备份"
            message={
              <div className="close-confirm">
                <p className="close-confirm-tip">
                  此备份{shell.importMeta.exported_at
                    ? `生成于 ${new Date(shell.importMeta.exported_at).toLocaleString("zh-CN")}`
                    : shell.importMeta.latest_updated
                      ? `最新记录时间为 ${new Date(shell.importMeta.latest_updated).toLocaleString("zh-CN")}（旧版无备份日期）`
                      : "日期未知"}
                  ，含 <strong>{shell.importMeta.count}</strong> 条事务
                  {shell.importMeta.countdown_count != null ? (
                    <>
                      、<strong>{shell.importMeta.countdown_count}</strong> 条倒数日
                    </>
                  ) : (
                    <>（旧版备份不含倒数日，当前倒数日将保留）</>
                  )}
                  。
                </p>
                <p className="muted close-confirm-tip">
                  导入将以备份内容<strong>覆盖当前全部数据</strong>，且不可撤销。
                </p>
              </div>
            }
            confirmLabel="确认导入"
            tone="danger"
            onCancel={shell.dismissImport}
            onConfirm={shell.confirmImport}
          />
        )}
        {settingsOpen && (
          <SettingsModal
            key="settings"
            autostart={shell.autostart}
            onToggleAutostart={shell.toggleAutostart}
            checkSoundOn={shell.checkSoundOn}
            onToggleCheckSound={shell.toggleCheckSound}
            inboxCount={inbox.length}
            isDev={isDev}
            onClose={() => setSettingsOpen(false)}
          />
        )}
        {shell.closeConfirm && (
          <ConfirmModal
            key="close-confirm"
            title="关闭 NowTree"
            message="要最小化到托盘，还是退出程序？"
            cancelLabel="最小化到托盘"
            confirmLabel="退出"
            tone="danger"
            footerLeft={
              <label className="close-confirm-ask">
                <input
                  type="checkbox"
                  checked={shell.dontAskAgain}
                  onChange={(e) => shell.setDontAskAgain(e.target.checked)}
                />
                不再提示
              </label>
            }
            onClose={shell.dismissCloseConfirm}
            onCancel={() => shell.chooseClose("tray")}
            onConfirm={() => shell.chooseClose("exit")}
          />
        )}
        {updateFound && (
          <UpdateModal
            key="update"
            available={updateFound}
            onClose={() => setUpdateFound(null)}
          />
        )}
      </AnimatePresence>
      {/* 1.1.3 / 1.3.0 / 1.5.0：底部居中对称投递口（仅拖拽中显形，按需展示「加入 Next」与「最小启动」） */}
      <div className="drop-dock">
        <TrashDrop />
        <NextDrop />
        <FocusDrop focusOpen={focusOpen} />
      </div>
      {toast && (
        <div className="toast">
          <span>{toast}</span>
          {toastAction && (
            <button
              className="toast-action"
              type="button"
              onClick={() => {
                // 先收起当前 toast，再执行回调：若回调本身会再弹新 toast（如「已恢复」），不会被误清。
                const action = toastAction;
                dismissToast();
                action.onClick();
              }}
            >
              {toastAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
