// 时段分界线设置弹窗（2.0：24h 可拖拽分界线滑块 + 底部刻度 + 色块内直接显示时长）。
import { useRef, useState } from "react";
import Modal from "./common/Modal";
import {
  getSlotBounds,
  isValidBounds,
  resetSlotBounds,
  setSlotBounds,
  type SlotBounds,
} from "../utils/slotBounds";
import { dailyPreviewCard, pushReminderCards } from "../services/reminders";
import { useTxStore } from "../store/useTxStore";
import { showToast } from "../toast";

interface SlotBoundsModalProps {
  onClose: () => void;
}

type HandleKey = "morningStart" | "noonStart" | "eveningStart";

const TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export default function SlotBoundsModal({ onClose }: SlotBoundsModalProps) {
  const [draft, setDraft] = useState<SlotBounds>(() => ({ ...getSlotBounds() }));
  const [activeKey, setActiveKey] = useState<HandleKey | null>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activeTxs = useTxStore((s) => s.active);

  const valid = isValidBounds(draft);
  const { morningStart: m, noonStart: n, eveningStart: e } = draft;
  const pct = (h: number) => `${(h / 24) * 100}%`;

  function previewMorning() {
    void pushReminderCards([dailyPreviewCard("morning", activeTxs)]).then(
      (delivered) =>
        showToast(
          delivered
            ? "已弹出早时段摘要预览"
            : "预览被跳过：弹窗通知已关闭",
        ),
      (err) => showToast("弹窗创建失败：" + ((err as Error)?.message ?? String(err))),
    );
  }

  function startDrag(key: HandleKey, ev: React.PointerEvent<HTMLDivElement>) {
    ev.preventDefault();
    const el = ev.currentTarget;
    el.setPointerCapture(ev.pointerId);
    setActiveKey(key);

    const onMove = (mv: PointerEvent) => {
      const track = trackRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (mv.clientX - rect.left) / rect.width));
      const raw = Math.round(ratio * 24);
      setDraft((prev) => {
        if (key === "morningStart") {
          return { ...prev, morningStart: Math.max(1, Math.min(prev.noonStart - 1, raw)) };
        }
        if (key === "noonStart") {
          return { ...prev, noonStart: Math.max(prev.morningStart + 1, Math.min(prev.eveningStart - 1, raw)) };
        }
        return { ...prev, eveningStart: Math.max(prev.noonStart + 1, Math.min(23, raw)) };
      });
    };

    const onUp = () => {
      setActiveKey(null);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  }

  function nudge(key: HandleKey, delta: number) {
    setDraft((prev) => {
      if (key === "morningStart") {
        return { ...prev, morningStart: Math.max(1, Math.min(prev.noonStart - 1, prev.morningStart + delta)) };
      }
      if (key === "noonStart") {
        return { ...prev, noonStart: Math.max(prev.morningStart + 1, Math.min(prev.eveningStart - 1, prev.noonStart + delta)) };
      }
      return { ...prev, eveningStart: Math.max(prev.noonStart + 1, Math.min(23, prev.eveningStart + delta)) };
    });
  }

  function save() {
    if (!valid) return;
    setSlotBounds(draft);
    onClose();
  }

  function restore() {
    resetSlotBounds();
    onClose();
  }

  const segText = (name: string, hrs: number) => (hrs >= 4 ? `${name} ${hrs}h` : hrs >= 2 ? `${hrs}h` : "");

  return (
    <Modal title="时段分界线" onClose={onClose} className="modal-compact">
      <div className="slot-slider-wrap">
        <div className="slot-slider-track" ref={trackRef}>
          <div className="slot-slider-fill slot-slider-fill--rest first" style={{ left: "0%", width: pct(m) }}>
            {segText("休息", m)}
          </div>
          <div className="slot-slider-fill slot-slider-fill--morning" style={{ left: pct(m), width: pct(n - m) }}>
            {segText("早", n - m)}
          </div>
          <div className="slot-slider-fill slot-slider-fill--noon" style={{ left: pct(n), width: pct(e - n) }}>
            {segText("午", e - n)}
          </div>
          <div className="slot-slider-fill slot-slider-fill--evening last" style={{ left: pct(e), width: pct(24 - e) }}>
            {segText("晚", 24 - e)}
          </div>

          {(
            [
              ["morningStart", m, "早起点"],
              ["noonStart", n, "午起点"],
              ["eveningStart", e, "晚起点"],
            ] as const
          ).map(([key, val, label]) => (
            <div
              key={key}
              className={`slot-slider-handle${activeKey === key ? " active" : ""}`}
              style={{ left: pct(val) }}
              role="slider"
              tabIndex={0}
              aria-label={label}
              aria-valuemin={key === "morningStart" ? 1 : key === "noonStart" ? m + 1 : n + 1}
              aria-valuemax={key === "morningStart" ? n - 1 : key === "noonStart" ? e - 1 : 23}
              aria-valuenow={val}
              aria-valuetext={`${pad(val)}:00`}
              onPointerDown={(ev) => startDrag(key, ev)}
              onKeyDown={(ev) => {
                if (ev.key === "ArrowLeft" || ev.key === "ArrowDown") {
                  ev.preventDefault();
                  nudge(key, -1);
                } else if (ev.key === "ArrowRight" || ev.key === "ArrowUp") {
                  ev.preventDefault();
                  nudge(key, 1);
                }
              }}
            >
              <span className="slot-slider-tip num">{pad(val)}:00</span>
            </div>
          ))}
        </div>

        <div className="slot-slider-ticks num" aria-hidden="true">
          {TICKS.map((h) => {
            const major = h % 6 === 0;
            return (
              <span key={h} className={`slot-tick${major ? " major" : ""}`} style={{ left: pct(h) }}>
                <i />
                {major ? pad(h) : ""}
              </span>
            );
          })}
        </div>
      </div>

      <div className="ui-modal-footer">
        <div className="ui-modal-footer-left">
          <button type="button" className="btn-ghost" onClick={restore}>
            恢复默认
          </button>
        </div>
        <div className="ui-modal-footer-right">
          <button type="button" className="btn-ghost" onClick={previewMorning}>
            预览
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn-primary" onClick={save} disabled={!valid}>
            保存
          </button>
        </div>
      </div>
    </Modal>
  );
}
