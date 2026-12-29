// 0.1.20 / 2.0：主题设置弹窗（双岛毛玻璃 + 尤加利青微缩预览 SVG，零锯齿 50/50 clipPath 裁切）。
// 复用 App 的 theme / chooseTheme（单一数据源，确保高亮与全局主题一致）。
import { useId } from "react";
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

interface MiniPalette {
  base: string;
  glowTeal: string;
  glowAmber: string;
  glowBlue: string;
  sidebar: string;
  main: string;
  border: string;
  hi: string;
  accent: string;
  warn: string;
  p5: string;
  p5Soft: string;
  navActive: string;
  navBar: string;
  navBarMuted: string;
  row: string;
  rowBorder: string;
  titleBar: string;
  rowText: string;
  rowTextMuted: string;
  dock: string;
  treeDeep: string;
  treeLight: string;
  pillBg: string;
}

const DARK_PAL: MiniPalette = {
  base: "#0D1216",
  glowTeal: "rgba(92,178,160,0.34)",
  glowAmber: "rgba(226,174,88,0.22)",
  glowBlue: "rgba(102,136,216,0.24)",
  sidebar: "rgba(20,27,32,0.68)",
  main: "rgba(16,22,27,0.58)",
  border: "rgba(255,255,255,0.13)",
  hi: "rgba(255,255,255,0.22)",
  accent: "#6EC0AD",
  warn: "#F0BE6B",
  p5: "#F08084",
  p5Soft: "rgba(240,128,132,0.18)",
  navActive: "rgba(255,255,255,0.12)",
  navBar: "rgba(243,246,248,0.62)",
  navBarMuted: "rgba(176,187,197,0.30)",
  row: "rgba(255,255,255,0.065)",
  rowBorder: "rgba(255,255,255,0.095)",
  titleBar: "rgba(243,246,248,0.56)",
  rowText: "rgba(243,246,248,0.34)",
  rowTextMuted: "rgba(176,187,197,0.24)",
  dock: "rgba(255,255,255,0.055)",
  treeDeep: "#2D5A50",
  treeLight: "#9AD0C4",
  pillBg: "rgba(110,192,173,0.20)",
};

const LIGHT_PAL: MiniPalette = {
  base: "#E3EAE8",
  glowTeal: "rgba(72,152,136,0.30)",
  glowAmber: "rgba(228,176,84,0.25)",
  glowBlue: "rgba(108,136,204,0.20)",
  sidebar: "rgba(250,252,251,0.74)",
  main: "rgba(246,249,248,0.64)",
  border: "rgba(20,40,35,0.12)",
  hi: "rgba(255,255,255,0.92)",
  accent: "#2F6E5E",
  warn: "#8A590E",
  p5: "#B83A41",
  p5Soft: "rgba(184,58,65,0.13)",
  navActive: "rgba(255,255,255,0.94)",
  navBar: "rgba(19,29,26,0.52)",
  navBarMuted: "rgba(70,87,82,0.24)",
  row: "rgba(255,255,255,0.82)",
  rowBorder: "rgba(20,40,35,0.09)",
  titleBar: "rgba(19,29,26,0.48)",
  rowText: "rgba(19,29,26,0.28)",
  rowTextMuted: "rgba(70,87,82,0.20)",
  dock: "rgba(255,255,255,0.56)",
  treeDeep: "#28594C",
  treeLight: "#7EB1A1",
  pillBg: "rgba(47,110,94,0.16)",
};

function MiniGlassScene({ p, uid }: { p: MiniPalette; uid: string }) {
  return (
    <g>
      <rect width="120" height="72" fill={p.base} />
      <circle cx="10" cy="10" r="34" fill={`url(#${uid}-t)`} />
      <circle cx="106" cy="4" r="30" fill={`url(#${uid}-a)`} />
      <circle cx="96" cy="68" r="36" fill={`url(#${uid}-b)`} />

      {/* 左岛：侧栏 + 激活胶囊 + 玻璃树坞 */}
      <rect x="4" y="4" width="29" height="64" rx="5" fill={p.sidebar} stroke={p.border} strokeWidth="0.7" />
      <line x1="9" y1="4.5" x2="28" y2="4.5" stroke={p.hi} strokeWidth="0.7" strokeLinecap="round" />
      <rect x="8.5" y="9" width="5" height="5" rx="1.6" fill={p.accent} opacity="0.9" />
      <rect x="15.5" y="10.2" width="12" height="2.6" rx="1.3" fill={p.navBar} />

      <rect x="7" y="18.5" width="23" height="7" rx="2.5" fill={p.navActive} />
      <circle cx="10.5" cy="22" r="1.4" fill={p.accent} />
      <rect x="13.5" y="20.7" width="10" height="2.6" rx="1.3" fill={p.navBar} />
      <rect x="25.2" y="20.5" width="3.2" height="3" rx="1.5" fill={p.accent} />

      <rect x="13.5" y="29" width="11" height="2.4" rx="1.2" fill={p.navBarMuted} />
      <rect x="13.5" y="35.5" width="9" height="2.4" rx="1.2" fill={p.navBarMuted} />

      <rect x="7" y="44" width="23" height="20" rx="3.5" fill={p.dock} stroke={p.border} strokeWidth="0.6" />
      <circle cx="18.5" cy="52" r="5" fill={p.treeDeep} opacity="0.9" />
      <circle cx="16.5" cy="51.2" r="3" fill={p.treeLight} opacity="0.88" />
      <circle cx="21" cy="52.6" r="2.2" fill={p.treeLight} opacity="0.78" />
      <line x1="18.5" y1="54.5" x2="18.5" y2="59.5" stroke={p.navBarMuted} strokeWidth="0.9" strokeLinecap="round" />
      <circle cx="14.5" cy="61.5" r="1" fill={p.warn} />
      <rect x="16.6" y="60.6" width="8.5" height="1.8" rx="0.9" fill={p.navBarMuted} />

      {/* 右岛：沉浸顶栏 + 时段胶囊 + 独立微卡 */}
      <rect x="37" y="4" width="79" height="64" rx="5" fill={p.main} stroke={p.border} strokeWidth="0.7" />
      <line x1="42" y1="4.5" x2="111" y2="4.5" stroke={p.hi} strokeWidth="0.7" strokeLinecap="round" />
      <line x1="37.5" y1="15.5" x2="115.5" y2="15.5" stroke={p.border} strokeWidth="0.6" />

      <rect x="42" y="7.5" width="21" height="5" rx="2.5" fill={p.pillBg} stroke={p.accent} strokeOpacity="0.45" strokeWidth="0.5" />
      <rect x="45.5" y="9.2" width="14" height="1.6" rx="0.8" fill={p.accent} />
      <circle cx="101.5" cy="10" r="1.2" fill={p.navBarMuted} />
      <circle cx="106" cy="10" r="1.2" fill={p.navBarMuted} />
      <circle cx="110.5" cy="10" r="1.2" fill={p.navBarMuted} />

      <rect x="43" y="20.5" width="24" height="4" rx="2" fill={p.titleBar} />

      {/* 微卡 1（p5 珊瑚红圆环） */}
      <rect x="43" y="28.5" width="67" height="10.5" rx="3.2" fill={p.row} stroke={p.rowBorder} strokeWidth="0.65" />
      <line x1="46" y1="29" x2="107" y2="29" stroke={p.hi} strokeOpacity="0.55" strokeWidth="0.5" />
      <circle cx="49.5" cy="33.7" r="2.4" fill={p.p5Soft} stroke={p.p5} strokeWidth="1" />
      <rect x="55" y="32.3" width="34" height="2.8" rx="1.4" fill={p.rowText} />
      <rect x="97" y="32.3" width="9" height="2.8" rx="1.4" fill={p.accent} opacity="0.55" />

      {/* 微卡 2（尤加利青勾选圆环） */}
      <rect x="43" y="42" width="67" height="10.5" rx="3.2" fill={p.row} stroke={p.rowBorder} strokeWidth="0.65" />
      <line x1="46" y1="42.5" x2="107" y2="42.5" stroke={p.hi} strokeOpacity="0.55" strokeWidth="0.5" />
      <circle cx="49.5" cy="47.2" r="2.4" fill={p.accent} />
      <rect x="55" y="45.8" width="26" height="2.8" rx="1.4" fill={p.rowTextMuted} />

      {/* 微卡 3（默认中性圆环） */}
      <rect x="43" y="55.5" width="67" height="9.5" rx="3.2" fill={p.row} stroke={p.rowBorder} strokeWidth="0.65" />
      <circle cx="49.5" cy="60.2" r="2.2" fill="none" stroke={p.navBarMuted} strokeWidth="0.9" />
      <rect x="55" y="58.9" width="39" height="2.6" rx="1.3" fill={p.rowText} opacity="0.85" />
    </g>
  );
}

function GlowDefs({ p, uid }: { p: MiniPalette; uid: string }) {
  return (
    <>
      <radialGradient id={`${uid}-t`}>
        <stop offset="0%" stopColor={p.glowTeal} />
        <stop offset="100%" stopColor="transparent" />
      </radialGradient>
      <radialGradient id={`${uid}-a`}>
        <stop offset="0%" stopColor={p.glowAmber} />
        <stop offset="100%" stopColor="transparent" />
      </radialGradient>
      <radialGradient id={`${uid}-b`}>
        <stop offset="0%" stopColor={p.glowBlue} />
        <stop offset="100%" stopColor="transparent" />
      </radialGradient>
    </>
  );
}

function ThemePreviewSvg({ mode }: { mode: ThemeMode }) {
  const uid = useId().replace(/:/g, "");
  if (mode === "dark") {
    return (
      <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
        <defs>
          <GlowDefs p={DARK_PAL} uid={`${uid}-d`} />
        </defs>
        <MiniGlassScene p={DARK_PAL} uid={`${uid}-d`} />
      </svg>
    );
  }
  if (mode === "light") {
    return (
      <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
        <defs>
          <GlowDefs p={LIGHT_PAL} uid={`${uid}-l`} />
        </defs>
        <MiniGlassScene p={LIGHT_PAL} uid={`${uid}-l`} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 120 72" className="theme-svg" aria-hidden="true">
      <defs>
        <GlowDefs p={DARK_PAL} uid={`${uid}-d`} />
        <GlowDefs p={LIGHT_PAL} uid={`${uid}-l`} />
        <clipPath id={`${uid}-right-half`}>
          <rect x="60" y="0" width="60" height="72" />
        </clipPath>
      </defs>
      <MiniGlassScene p={DARK_PAL} uid={`${uid}-d`} />
      <g clipPath={`url(#${uid}-right-half)`}>
        <MiniGlassScene p={LIGHT_PAL} uid={`${uid}-l`} />
      </g>
      <line x1="60" y1="0" x2="60" y2="72" stroke="rgba(128,142,140,0.45)" strokeWidth="0.9" />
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
