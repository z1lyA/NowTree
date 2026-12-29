// 2.0：全局快捷键（数字切视图 / Enter 快速新建）的焦点仲裁，单一真相。
// 为什么抽出：2.0 起常规事务行主体可 Tab 聚焦并按 Enter 打开编辑，必须与全局 Enter
// 快速新建互斥；把判定做成纯函数（输入是焦点快照而非 DOM），才能在 node 环境下单测。

export interface FocusSnapshot {
  tagName: string | null; // document.activeElement 的 tagName（大写），无焦点为 null
  isContentEditable: boolean;
  isRowBody: boolean; // 焦点是否落在可聚焦的事务行主体（带 data-tx-row-body）上
  hasModal: boolean; // 页面上是否存在弹窗遮罩
}

// shortcut：执行全局快捷键；blocked：不处理，放行默认行为；
// blocked-suppress-click：不处理，且调用方需 preventDefault，拦截按钮被回车「点击」。
export type GlobalKeyDecision = "shortcut" | "blocked" | "blocked-suppress-click";

const TYPING_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON"]);

export function decideGlobalKey(key: string, s: FocusSnapshot): GlobalKeyDecision {
  const typing = (s.tagName != null && TYPING_TAGS.has(s.tagName)) || s.isContentEditable;
  if (typing || s.hasModal) {
    // 0.1.20：无弹窗且焦点落在按钮上（如保存后焦点回落到编辑按钮）时，回车既会触发全局「新增」，
    // 又会默认「点击该按钮」，故拦截其默认点击；弹窗内则放行，保证 Tab 到「保存」按回车仍能保存。
    if (!s.hasModal && s.tagName === "BUTTON" && key === "Enter") return "blocked-suppress-click";
    return "blocked";
  }
  // 聚焦事务行时 Enter 归行自己（打开编辑）；数字键切视图不受影响。
  if (s.isRowBody && key === "Enter") return "blocked";
  return "shortcut";
}

const TEXT_INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

// 仅在非文本输入、无弹窗且无 Alt/Shift 修饰时拦截 Ctrl+Z / Cmd+Z 触发当前「撤销」提示条；
// 允许焦点停留在按钮或事务行上（刚勾选完成/删除后焦点常留在此处）。
export function shouldTriggerUndoToast(
  e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean },
  s: FocusSnapshot,
): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return false;
  if (e.key.toLowerCase() !== "z") return false;
  if (s.hasModal || s.isContentEditable) return false;
  if (s.tagName != null && TEXT_INPUT_TAGS.has(s.tagName)) return false;
  return true;
}

// DOM 适配：从当前焦点元素与文档生成快照（薄层，不含判定逻辑）。
export function snapshotFocus(doc: Document): FocusSnapshot {
  const el = doc.activeElement as HTMLElement | null;
  return {
    tagName: el ? el.tagName : null,
    isContentEditable: !!el?.isContentEditable,
    isRowBody: !!el?.closest?.("[data-tx-row-body]"),
    hasModal: !!doc.querySelector(".modal-overlay"),
  };
}
