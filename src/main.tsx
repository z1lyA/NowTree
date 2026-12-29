import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import App from "./App";
import ErrorBoundary, { reportFrontendError } from "./components/ErrorBoundary";
import "./styles/index.css";
import { applyStoredTheme } from "./hooks/useTheme";

// 首帧之前先套用主题，否则会闪一下深色（原因见 applyStoredTheme 的说明）。
applyStoredTheme();

window.addEventListener("error", (e) => {
  const detail = e.error instanceof Error ? `${e.error.name}: ${e.error.message}` : e.message;
  reportFrontendError(`window.error: ${detail}`);
});

window.addEventListener("unhandledrejection", (e) => {
  const reason = e.reason instanceof Error ? `${e.reason.name}: ${e.reason.message}` : String(e.reason);
  reportFrontendError(`unhandledrejection: ${reason}`);
});

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>
);
