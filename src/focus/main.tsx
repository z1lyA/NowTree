import React from "react";
import ReactDOM from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import "../styles/index.css";
import FocusApp from "./FocusApp";

async function syncTheme() {
  const saved = localStorage.getItem("nowtree_theme") ?? "system";
  if (saved === "light" || saved === "dark") {
    document.documentElement.setAttribute("data-theme", saved);
    return;
  }
  try {
    const sys = await invoke<string>("get_system_theme");
    document.documentElement.setAttribute("data-theme", sys === "light" ? "light" : "dark");
  } catch {
    document.documentElement.setAttribute("data-theme", "dark");
  }
}

void syncTheme();

ReactDOM.createRoot(document.getElementById("focus-root")!).render(
  <React.StrictMode>
    <FocusApp />
  </React.StrictMode>,
);
