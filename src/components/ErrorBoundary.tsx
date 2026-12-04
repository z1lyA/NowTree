import React from "react";
import { invoke } from "@tauri-apps/api/core";

interface ErrorBoundaryState {
  error: Error | null;
  copied: boolean;
}

export function reportFrontendError(message: string, level: "ERROR" | "WARN" = "ERROR") {
  void invoke("log_frontend_error", { level, message }).catch(() => {});
}

export default class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null, copied: false };

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const stack = info.componentStack ? `\n${info.componentStack}` : "";
    reportFrontendError(`${error.name}: ${error.message}${stack}`);
  }

  private handleCopy = async () => {
    const err = this.state.error;
    if (!err) return;
    const text = `${err.name}: ${err.message}\n${err.stack ?? ""}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      this.setState({ copied: true });
    } catch {
      /* 剪贴板不可用时静默忽略 */
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        style={{
          height: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "14px",
          padding: "24px",
          background: "var(--bg)",
          color: "var(--text)",
        }}
      >
        <div>界面发生异常：{this.state.error.message}</div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button type="button" className="btn-ghost" onClick={this.handleCopy}>
            {this.state.copied ? "已复制" : "复制错误信息"}
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => window.location.reload()}
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }
}
