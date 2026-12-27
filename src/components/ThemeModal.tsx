// 0.1.20 / 2.0：主题设置弹窗（微缩应用窗口 SVG 预览卡，零锯齿 clipPath 裁切）。
// 复用 App 的 theme / chooseTheme（单一数据源，确保高亮与全局主题一致）。
import Modal from "./common/Modal";
import type { ThemeMode } from "../hooks/useTheme";

interface ThemeModalProps {
  theme: ThemeMode;
  onChoose: (m: ThemeMode) => void;
  onClose: () => void;
}

const OPTIONS: { mode: ThemeMode; label: string }[] = [
  { mode: "dark", label: "深色" },
  { mode: "light", label: "浅色" },
  { mode: "system", label: "跟随系统" },
];

function ThemePreviewSvg({ mode }: { mode: ThemeMode }) {
  if (mode === "dark") {
    return (
      <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
        <rect width="120" height="72" fill="#121417" />
        <rect width="32" height="72" fill="#181B20" />
        <line x1="32" y1="0" x2="32" y2="72" stroke="rgba(255,255,255,0.08)" />
        <circle cx="9" cy="12" r="3" fill="#6B988C" />
        <rect x="7" y="24" width="18" height="4" rx="2" fill="rgba(255,255,255,0.22)" />
        <rect x="7" y="34" width="14" height="4" rx="2" fill="rgba(255,255,255,0.12)" />
        <rect x="7" y="44" width="16" height="4" rx="2" fill="rgba(255,255,255,0.12)" />
        <rect x="42" y="10" width="28" height="5" rx="2.5" fill="rgba(255,255,255,0.35)" />
        <rect x="42" y="23" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
        <circle cx="49" cy="28" r="2.5" fill="none" stroke="#6B988C" strokeWidth="1.2" />
        <rect x="56" y="26.5" width="38" height="3" rx="1.5" fill="rgba(255,255,255,0.24)" />
        <rect x="42" y="37" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
        <rect x="56" y="40.5" width="28" height="3" rx="1.5" fill="rgba(255,255,255,0.18)" />
        <rect x="42" y="51" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
        <rect x="56" y="54.5" width="44" height="3" rx="1.5" fill="rgba(255,255,255,0.14)" />
      </svg>
    );
  }
  if (mode === "light") {
    return (
      <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
        <rect width="120" height="72" fill="#F4F6F9" />
        <rect width="32" height="72" fill="#EAEDF2" />
        <line x1="32" y1="0" x2="32" y2="72" stroke="rgba(15,20,30,0.08)" />
        <circle cx="9" cy="12" r="3" fill="#4B776B" />
        <rect x="7" y="24" width="18" height="4" rx="2" fill="rgba(15,20,30,0.22)" />
        <rect x="7" y="34" width="14" height="4" rx="2" fill="rgba(15,20,30,0.12)" />
        <rect x="7" y="44" width="16" height="4" rx="2" fill="rgba(15,20,30,0.12)" />
        <rect x="42" y="10" width="28" height="5" rx="2.5" fill="rgba(15,20,30,0.34)" />
        <rect x="42" y="23" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
        <circle cx="49" cy="28" r="2.5" fill="none" stroke="#4B776B" strokeWidth="1.2" />
        <rect x="56" y="26.5" width="38" height="3" rx="1.5" fill="rgba(15,20,30,0.24)" />
        <rect x="42" y="37" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
        <rect x="56" y="40.5" width="28" height="3" rx="1.5" fill="rgba(15,20,30,0.16)" />
        <rect x="42" y="51" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
        <rect x="56" y="54.5" width="44" height="3" rx="1.5" fill="rgba(15,20,30,0.13)" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
      <defs>
        <clipPath id="nt-theme-right-half">
          <rect x="60" y="0" width="60" height="72" />
        </clipPath>
      </defs>
      <g>
        <rect width="120" height="72" fill="#121417" />
        <rect width="32" height="72" fill="#181B20" />
        <line x1="32" y1="0" x2="32" y2="72" stroke="rgba(255,255,255,0.08)" />
        <circle cx="9" cy="12" r="3" fill="#6B988C" />
        <rect x="7" y="24" width="18" height="4" rx="2" fill="rgba(255,255,255,0.22)" />
        <rect x="7" y="34" width="14" height="4" rx="2" fill="rgba(255,255,255,0.12)" />
        <rect x="42" y="10" width="28" height="5" rx="2.5" fill="rgba(255,255,255,0.35)" />
        <rect x="42" y="23" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
        <rect x="42" y="37" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
        <rect x="42" y="51" width="68" height="10" rx="3" fill="#1B1E24" stroke="rgba(255,255,255,0.06)" />
      </g>
      <g clipPath="url(#nt-theme-right-half)">
        <rect width="120" height="72" fill="#F4F6F9" />
        <rect x="42" y="10" width="28" height="5" rx="2.5" fill="rgba(15,20,30,0.34)" />
        <rect x="42" y="23" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
        <rect x="42" y="37" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
        <rect x="42" y="51" width="68" height="10" rx="3" fill="#FFFFFF" stroke="rgba(15,20,30,0.07)" />
      </g>
      <line x1="60" y1="0" x2="60" y2="72" stroke="rgba(128,133,143,0.35)" strokeWidth="1" />
    </svg>
  );
}

export default function ThemeModal({ theme, onChoose, onClose }: ThemeModalProps) {
  return (
    <Modal title="主题" onClose={onClose} closeOnMask className="modal-theme">
      <div className="theme-grid" role="radiogroup" aria-label="外观主题">
        {OPTIONS.map((o) => {
          const active = theme === o.mode;
          return (
            <button
              key={o.mode}
              type="button"
              role="radio"
              aria-checked={active}
              className={`theme-card ${active ? "on" : ""}`}
              onClick={() => onChoose(o.mode)}
            >
              <ThemePreviewSvg mode={o.mode} />
              <span className="theme-card-label">{o.label}</span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
