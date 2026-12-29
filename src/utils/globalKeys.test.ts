import { describe, it, expect } from "vitest";
import { decideGlobalKey, shouldTriggerUndoToast, type FocusSnapshot } from "./globalKeys";

const base: FocusSnapshot = {
  tagName: "BODY",
  isContentEditable: false,
  isRowBody: false,
  hasModal: false,
};
const at = (p: Partial<FocusSnapshot>): FocusSnapshot => ({ ...base, ...p });

describe("decideGlobalKey · Enter 快速新建仲裁", () => {
  it("焦点在页面空白处按 Enter 触发快速新建", () => {
    expect(decideGlobalKey("Enter", at({}))).toBe("shortcut");
  });

  it("焦点在表单输入控件里时不触发", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(decideGlobalKey("Enter", at({ tagName }))).toBe("blocked");
    }
    expect(decideGlobalKey("Enter", at({ tagName: "DIV", isContentEditable: true }))).toBe("blocked");
  });

  it("有弹窗打开时不触发，且放行弹窗里按钮的默认回车点击", () => {
    expect(decideGlobalKey("Enter", at({ hasModal: true }))).toBe("blocked");
    expect(decideGlobalKey("Enter", at({ hasModal: true, tagName: "BUTTON" }))).toBe("blocked");
  });

  it("焦点在可聚焦的事务行主体上时不触发（交给行自己打开编辑）", () => {
    expect(decideGlobalKey("Enter", at({ tagName: "LI", isRowBody: true }))).toBe("blocked");
  });

  it("无弹窗时焦点在按钮上按 Enter：不触发，并要求拦截按钮默认点击", () => {
    expect(decideGlobalKey("Enter", at({ tagName: "BUTTON" }))).toBe("blocked-suppress-click");
  });
});

describe("decideGlobalKey · 数字切换视图", () => {
  it("页面空白处与聚焦事务行时都可用数字键切换视图", () => {
    expect(decideGlobalKey("2", at({}))).toBe("shortcut");
    expect(decideGlobalKey("2", at({ tagName: "LI", isRowBody: true }))).toBe("shortcut");
  });

  it("输入框内、按钮上或弹窗内不拦截数字键", () => {
    expect(decideGlobalKey("2", at({ tagName: "INPUT" }))).toBe("blocked");
    expect(decideGlobalKey("2", at({ tagName: "BUTTON" }))).toBe("blocked");
    expect(decideGlobalKey("2", at({ hasModal: true }))).toBe("blocked");
  });
});

describe("shouldTriggerUndoToast · Ctrl+Z 撤销提示条仲裁", () => {
  const key = (p: Partial<{ key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }>) => ({
    key: "z",
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...p,
  });

  it("在空白处、事务行或按钮上按 Ctrl+Z / Cmd+Z（大小写 Z 均可）触发撤销", () => {
    expect(shouldTriggerUndoToast(key({}), at({}))).toBe(true);
    expect(shouldTriggerUndoToast(key({ key: "Z" }), at({ tagName: "LI", isRowBody: true }))).toBe(true);
    expect(shouldTriggerUndoToast(key({ ctrlKey: false, metaKey: true }), at({ tagName: "BUTTON" }))).toBe(true);
  });

  it("在文本输入控件、可编辑区域或弹窗内不拦截（保留原生文本撤销）", () => {
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT"]) {
      expect(shouldTriggerUndoToast(key({}), at({ tagName }))).toBe(false);
    }
    expect(shouldTriggerUndoToast(key({}), at({ tagName: "DIV", isContentEditable: true }))).toBe(false);
    expect(shouldTriggerUndoToast(key({}), at({ hasModal: true }))).toBe(false);
  });

  it("带 Shift/Alt 或非 z 键不触发", () => {
    expect(shouldTriggerUndoToast(key({ shiftKey: true }), at({}))).toBe(false);
    expect(shouldTriggerUndoToast(key({ altKey: true }), at({}))).toBe(false);
    expect(shouldTriggerUndoToast(key({ ctrlKey: false, metaKey: false }), at({}))).toBe(false);
    expect(shouldTriggerUndoToast(key({ key: "y" }), at({}))).toBe(false);
  });
});
