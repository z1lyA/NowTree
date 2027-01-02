// 右下角提醒窗口的 React 实现（1.7.1 三类专属定制布局）。
//
// 1.1.9 起是「一卡一窗口」：每个提醒窗口（标签 reminder-N）只渲染一张卡，
// 多张卡由 Rust 分配槽位、各自开窗并纵向排列，窗口之间不共享 React 状态。
//
// 四种卡片各自采用最贴合使用场景的布局：
//   - task      事务提醒：方向 D 极简紧凑横幅 + 10 秒倒计时细进度条（悬停暂停）
//   - review    Inbox 每周回顾：R1 数字锚点卡（左侧琥珀待整理数量徽章 + 底部轻分隔操作栏）
//   - daily     每日摘要 / 夜间休息：M1 时段报刊简卡（四时段氛围微晕 + 细引线短句 + 上限 5 条微行清单）
//   - countdown 倒数日提前提醒：剩余天数徽章卡（跟随标签色，不自动消失，仅「知道了」写回周期锚点）
//   - preview   设置里的实验卡：沿用 task 紧凑横幅，仅展示关闭按钮
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ReminderCard } from "../services/reminderCards";
import { snoozeTargetValue } from "../services/reminders";
import { getReminderPrefs } from "../utils/reminderPrefs";
import { useTheme, refreshSystemTheme } from "../hooks/useTheme";
import { TIME_SLOT_LABELS } from "../types/transaction";

// 时段 → 口语化时段词（早时段 = 上午安排，午 = 下午，晚 = 晚上）
const SLOT_PERIOD_WORD: Record<string, string> = {
  morning: "上午",
  noon: "下午",
  evening: "晚上",
};

// 无操作多久自动收起（鼠标悬停暂停），与 CSS .rcard-progress-bar 时长保持一致。
const AUTO_HIDE_MS = 10_000;
// 每日摘要卡片最多展示的任务数，避免早间任务过多撑满桌面右下角。
const MAX_DAILY_TASKS = 3;

let pendingLoaded = false;
let pendingCache: ReminderCard | null = null;
async function loadPendingCard(): Promise<ReminderCard | null> {
  if (!pendingLoaded) {
    pendingLoaded = true;
    pendingCache = await invoke<ReminderCard | null>("take_reminder_card");
  }
  return pendingCache;
}

function errText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  return "操作失败";
}

function BellIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function CalendarBadgeIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function SlotIcon({ slot }: { slot: string }) {
  if (slot === "morning") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2v2M4.93 4.93l1.41 1.41M20 12h2M2 12h2M19.07 4.93l-1.41 1.41" />
        <path d="M16 12a4 4 0 1 0-8 0" />
        <path d="M3 16h18M6 20h12" />
      </svg>
    );
  }
  if (slot === "noon") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (slot === "evening") {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        <path d="M19 3v3M20.5 4.5h-3" />
      </svg>
    );
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

/** 去掉「今天是 」前缀，让报刊简卡顶栏更简洁耐看 */
function compactDateText(text?: string | null): string {
  if (!text) return "";
  return text.replace(/^今天是\s*/, "").replace(/星期([日一二三四五六])/, "周$1");
}

export default function ReminderApp() {
  useTheme();
  const [card, setCard] = useState<ReminderCard | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const lastHeightRef = useRef(0);
  const prefs = getReminderPrefs();

  function closeCard() {
    setCard(null);
    setError("");
    void invoke("close_reminder_card").catch(() => {});
  }

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") void refreshSystemTheme();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    (async () => {
      try {
        const label = getCurrentWindow().label;
        unlisten = await listen<ReminderCard>("nowtree:reminder-push", (e) => {
          if (disposed) return;
          setCard(e.payload);
          setError("");
          setPaused(false);
        }, { target: { kind: "WebviewWindow", label } });
        const pending = await loadPendingCard();
        if (!disposed && pending) setCard(pending);
      } catch {
        /* 非 Tauri 环境（浏览器预览）没有事件/命令，忽略 */
      }
    })();
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  // 只有 task 卡是「通知」，10 秒自动收起（悬停暂停）；review / daily 等待用户手动确认。
  useEffect(() => {
    if (!card || paused) return;
    const autoHideMs = card.kind === "task" ? AUTO_HIDE_MS : null;
    if (!autoHideMs) return;
    const timer = window.setTimeout(() => closeCard(), autoHideMs);
    return () => window.clearTimeout(timer);
  }, [card, paused]);

  // 用 useLayoutEffect + rAF 在绘制后立刻测量并上报真实高度：
  // Rust 会等 fit_reminder_card 完成原子落位后再显示窗口，避免按默认高度闪现再瞬移。
  useLayoutEffect(() => {
    if (!card) return;
    const el = rootRef.current;
    if (!el) return;
    lastHeightRef.current = 0;
    let rafId = 0;
    let roTimer = 0;
    const measureAndFit = (force = false) => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      if (height < 1) return;
      if (!force && Math.abs(height - lastHeightRef.current) < 1) return;
      lastHeightRef.current = height;
      void invoke("fit_reminder_card", { height }).catch(() => {});
    };
    // 首次强制上报一次，确保处于 needs_reveal 的复用/新建窗口即使高度恰好等于旧值也会正常显示
    measureAndFit(true);
    rafId = window.requestAnimationFrame(() => measureAndFit(false));
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            window.clearTimeout(roTimer);
            roTimer = window.setTimeout(() => measureAndFit(false), 40);
          })
        : null;
    ro?.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(roTimer);
      ro?.disconnect();
    };
  }, [card]);

  function handlePointerDown(e: React.PointerEvent) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest("button, input, select, textarea, a")) return;
    try {
      void getCurrentWindow().startDragging().catch(() => {});
    } catch {
      /* 非 Tauri 环境忽略 */
    }
  }

  async function runCardAction(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  function acknowledgeTask(c: ReminderCard) {
    if (c.id == null) return;
    void runCardAction(async () => {
      await invoke("update_transaction", {
        id: c.id,
        patch: {
          reminder_done: 1,
          clear_reminder: true,
        },
      });
      closeCard();
      await emit("nowtree:data-changed");
    });
  }

  function snoozeTask(c: ReminderCard) {
    if (c.id == null) return;
    void runCardAction(async () => {
      await invoke("update_transaction", {
        id: c.id,
        patch: {
          reminder_time: snoozeTargetValue(new Date(), getReminderPrefs().snoozeMinutes),
          reminder_done: 0,
        },
      });
      closeCard();
      await emit("nowtree:data-changed");
    });
  }

  function openInbox() {
    void runCardAction(async () => {
      await emit("nowtree:open-view", "inbox");
      await invoke("show_main_window");
      closeCard();
    });
  }

  function acknowledgeDaily() {
    closeCard();
  }

  function acknowledgeCountdown(c: ReminderCard) {
    if (c.id == null || !c.occurrenceKey) {
      closeCard();
      return;
    }
    void runCardAction(async () => {
      // 仅写回倒数日本周期锚点键，绝不写入事务表、归档或月度树统计。
      await invoke("update_countdown", {
        id: c.id,
        patch: {
          remind_last_key: c.occurrenceKey,
        },
      });
      closeCard();
      await emit("nowtree:data-changed");
    });
  }

  if (!card) return null;

  const slot = card.slot ?? "morning";
  const dailyHiddenCount =
    card.kind === "daily" && slot !== "rest"
      ? Math.max(0, (card.tasks?.length ?? 0) - MAX_DAILY_TASKS)
      : 0;

  return (
    <div
      className={`reminder-root${paused ? " is-paused" : ""}`}
      ref={rootRef}
      onPointerDown={handlePointerDown}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* ① 事务提醒：方向 D 极简紧凑横幅 */}
      {card.kind === "task" && (
        <article className="rcard rcard--task">
          <div className="rcard-task-row">
            <span className="rcard-task-icon" aria-hidden="true">
              <BellIcon />
            </span>
            <div className="rcard-task-mid">
              <h3 className="rcard-task-title" title={card.title}>
                {card.title}
              </h3>
              {card.note && (
                <p className="rcard-task-sub" title={card.note}>
                  {card.note}
                </p>
              )}
            </div>
            <div className="rcard-task-cta">
              {card.preview ? (
                <button type="button" className="btn-ghost" onClick={closeCard}>
                  关闭
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() => snoozeTask(card)}
                    title={`${prefs.snoozeMinutes} 分钟后再提醒`}
                  >
                    稍后
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy}
                    onClick={() => acknowledgeTask(card)}
                  >
                    收到
                  </button>
                </>
              )}
            </div>
          </div>
          {error && <p className="rcard-error rcard-error--inset">{error}</p>}
          <div className="rcard-progress" aria-hidden="true">
            <div key={card.key} className="rcard-progress-bar" />
          </div>
        </article>
      )}

      {/* ② 每周回顾：R1 数字锚点卡 */}
      {card.kind === "review" && (
        <article className="rcard rcard--review">
          <div className="rcard-review-top">
            <div className="rcard-review-badge" aria-hidden="true">
              <span className="rcard-review-num num">{card.count ?? 0}</span>
              <span className="rcard-review-lbl">待整理</span>
            </div>
            <div className="rcard-review-body">
              <div className="rcard-review-krow">
                <span className="rcard-review-kicker">每周回顾 · Inbox</span>
                <button
                  type="button"
                  className="rcard-close"
                  onClick={closeCard}
                  aria-label="关闭"
                  title="关闭"
                >
                  ×
                </button>
              </div>
              <h3 className="rcard-review-title">{card.title}</h3>
              {card.note && <p className="rcard-note">{card.note}</p>}
              {error && <p className="rcard-error">{error}</p>}
            </div>
          </div>
          <div className="rcard-review-foot">
            {card.preview ? (
              <button type="button" className="btn-ghost" onClick={closeCard}>
                关闭
              </button>
            ) : (
              <>
                <button type="button" className="btn-ghost" disabled={busy} onClick={closeCard}>
                  知道了
                </button>
                <button type="button" className="btn-primary" disabled={busy} onClick={() => openInbox()}>
                  去整理
                </button>
              </>
            )}
          </div>
        </article>
      )}

      {/* ③ 每日摘要 / 夜间休息：M1 时段报刊简卡 */}
      {card.kind === "daily" && (
        <article className={`rcard rcard--daily rcard--slot-${slot}`}>
          <div className="rcard-daily-inner">
            <div className="rcard-daily-head">
              <div className="rcard-daily-greet">
                <span className="rcard-slot-badge" aria-hidden="true">
                  <SlotIcon slot={slot} />
                </span>
                <div className="rcard-daily-htext">
                  <h3 className="rcard-daily-title">{card.title}</h3>
                  <span className="rcard-daily-date">
                    {compactDateText(card.dateText)}
                    {slot === "rest" ? " · 休息时段" : ""}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="rcard-close"
                onClick={closeCard}
                aria-label="关闭"
                title="关闭"
              >
                ×
              </button>
            </div>

            {card.quote && <p className="rcard-quote">{card.quote}</p>}

            {slot === "rest" ? (
              <p className="rcard-rest-line">夜深了，早点休息吧，把未完成的留给明天。</p>
            ) : (
              <DailyTaskList card={card} slot={slot} />
            )}

            {error && <p className="rcard-error">{error}</p>}

            <div className="rcard-daily-foot">
              <span className="rcard-more num">
                {dailyHiddenCount > 0 ? `余下 ${dailyHiddenCount} 条未展示` : ""}
              </span>
              {card.preview ? (
                <button type="button" className="btn-ghost" onClick={closeCard}>
                  关闭
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => acknowledgeDaily()}
                >
                  {slot === "rest" ? "知道了" : "收到"}
                </button>
              )}
            </div>
          </div>
        </article>
      )}

      {/* ④ 倒数日提前提醒：剩余天数徽章卡（不自动消失，仅「知道了」确认本周期） */}
      {card.kind === "countdown" && (() => {
        const daysRem = Math.max(0, card.daysRemaining ?? 0);
        const isToday = daysRem === 0;
        const rawColor = card.categoryColor ?? "accent";
        const cdColor = ["accent", "warn", "danger", "evening", "neutral"].includes(rawColor)
          ? rawColor
          : "accent";
        const statusText = isToday ? "就是今天" : `还有 ${daysRem} 天`;
        const subParts = [card.targetDate, statusText, card.note].filter(Boolean);
        return (
          <article className={`rcard rcard--countdown rcard--cd-${cdColor}`}>
            <div className="rcard-cd-top">
              <div className="rcard-cd-badge num" aria-hidden="true">
                <span className="rcard-cd-num">{isToday ? "今" : daysRem}</span>
                <span className="rcard-cd-unit">{isToday ? "天" : "天后"}</span>
              </div>
              <div className="rcard-cd-body">
                <div className="rcard-cd-kicker">
                  <CalendarBadgeIcon />
                  <span>倒数日{card.categoryLabel ? ` · ${card.categoryLabel}` : ""}</span>
                </div>
                <h3 className="rcard-cd-title" title={card.title}>
                  {card.title}
                </h3>
                <p className="rcard-cd-sub num" title={subParts.join(" · ")}>
                  {subParts.join(" · ")}
                </p>
                {error && <p className="rcard-error">{error}</p>}
              </div>
            </div>
            <div className="rcard-cd-foot">
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => acknowledgeCountdown(card)}
              >
                知道了
              </button>
            </div>
          </article>
        );
      })()}
    </div>
  );
}

function DailyTaskList({ card, slot }: { card: ReminderCard; slot: string }) {
  const tasks = card.tasks ?? [];
  const periodWord = SLOT_PERIOD_WORD[slot] ?? TIME_SLOT_LABELS[slot as keyof typeof TIME_SLOT_LABELS];
  const visible = tasks.slice(0, MAX_DAILY_TASKS);

  return (
    <div className="rcard-daily-sec">
      <div className="rcard-daily-shead">
        <span>{periodWord}安排</span>
        <span className="rcard-daily-pill num">{tasks.length} 项</span>
      </div>
      {visible.length > 0 ? (
        <ul className="rcard-tasks">
          {visible.map((title, i) => (
            <li key={`${card.key}-${i}`} className="rcard-task" title={title}>
              <span className="rcard-task-dot" aria-hidden="true" />
              <span className="rcard-task-text">{title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rcard-empty">这个时段暂无安排，按自己的节奏来就好。</p>
      )}
    </div>
  );
}
