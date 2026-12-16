import React from "react";
import ReactDOM from "react-dom/client";
import "../styles/index.css";
import FocusApp from "./FocusApp";
import { applyStoredTheme, refreshSystemTheme } from "../hooks/useTheme";

// 与主窗口同一套主题逻辑（useTheme.ts），不再自己读 localStorage：
// 1.3.x 这里读的是 "nowtree_theme"，而主窗口实际写的是 "nowtree.theme"，
// 于是读不到用户的选择，永远落到「跟随系统」。
// 首帧前先按本地偏好上色，避免闪一下深色。
applyStoredTheme();
void refreshSystemTheme();

// 主窗口改主题 / 系统色缓存变了：同源窗口会收到 storage 事件，立即重绘（窗口开着时切换也生效）。
window.addEventListener("storage", (e) => {
  if (e.key === null || e.key === "nowtree.theme" || e.key === "nowtree.systemTheme") {
    applyStoredTheme();
    void refreshSystemTheme();
  }
});

// 「跟随系统」模式下系统色可能在没有任何 storage 事件的情况下变化，低频复查一次。
window.setInterval(() => void refreshSystemTheme(), 20_000);

ReactDOM.createRoot(document.getElementById("focus-root")!).render(
  <React.StrictMode>
    <FocusApp />
  </React.StrictMode>,
);
