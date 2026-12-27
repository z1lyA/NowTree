// 1.3.0：新建/编辑习惯小弹窗（仅 名字 / 频率 / 时段 三项，不放解释文字）。
import { useState } from "react";
import Modal from "./common/Modal";
import SegmentedControl from "./common/SegmentedControl";
import { TIME_SLOT_LABELS, type TimeSlot, type Transaction } from "../types/transaction";
import {
  firstDueDateForRule,
  formatRepeatRule,
  parseRepeatRule,
  type RepeatKind,
  type RepeatRule,
} from "../services/habitService";
import { useTxStore } from "../store/useTxStore";

interface HabitFormModalProps {
  habit?: Transaction;
  onClose: () => void;
}

const SLOTS: TimeSlot[] = ["none", "morning", "noon", "evening"];
const WEEKDAYS = [
  { v: 1, label: "一" },
  { v: 2, label: "二" },
  { v: 3, label: "三" },
  { v: 4, label: "四" },
  { v: 5, label: "五" },
  { v: 6, label: "六" },
  { v: 7, label: "日" },
];

export default function HabitFormModal({ habit, onClose }: HabitFormModalProps) {
  const { createTx, updateTx } = useTxStore();
  const existing = parseRepeatRule(habit?.repeat_rule);

  const [title, setTitle] = useState(habit?.title ?? "");
  const [mode, setMode] = useState<"count" | "calendar">(
    existing && (existing.kind === "weekly_days" || existing.kind === "monthly_days")
      ? "calendar"
      : "count",
  );
  const [countPeriod, setCountPeriod] = useState<"daily" | "weekly_count" | "monthly_count">(
    existing?.kind === "weekly_count" || existing?.kind === "monthly_count"
      ? existing.kind
      : "daily",
  );
  const [countVal, setCountVal] = useState<number>(existing?.count ?? 3);
  const [calPeriod, setCalPeriod] = useState<"weekly_days" | "monthly_days">(
    existing?.kind === "monthly_days" ? "monthly_days" : "weekly_days",
  );
  const [weekDays, setWeekDays] = useState<number[]>(
    existing?.kind === "weekly_days" && existing.days?.length ? existing.days : [1, 3, 5],
  );
  const [monthDaysText, setMonthDaysText] = useState<string>(
    existing?.kind === "monthly_days" && existing.days?.length
      ? existing.days.join(",")
      : "15",
  );
  const [slot, setSlot] = useState<TimeSlot>(
    existing?.defaultSlot ?? habit?.time_slot ?? "none",
  );

  function toggleWeekday(d: number) {
    setWeekDays((prev) => {
      if (prev.includes(d)) {
        return prev.length > 1 ? prev.filter((x) => x !== d) : prev;
      }
      return [...prev, d].sort((a, b) => a - b);
    });
  }

  function buildRule(): RepeatRule {
    if (mode === "count") {
      const kind: RepeatKind = countPeriod;
      if (kind === "daily") return { kind: "daily", defaultSlot: slot };
      const max = kind === "weekly_count" ? 7 : 31;
      const safe = Math.max(1, Math.min(max, Math.round(countVal || 1)));
      return { kind, count: safe, defaultSlot: slot };
    }
    if (calPeriod === "weekly_days") {
      return { kind: "weekly_days", days: weekDays, defaultSlot: slot };
    }
    const parsed = monthDaysText
      .split(/[,，\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 31);
    const days = [...new Set(parsed)].sort((a, b) => a - b);
    return { kind: "monthly_days", days: days.length ? days : [1], defaultSlot: slot };
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    const rule = buildRule();
    const ruleStr = formatRepeatRule(rule);
    const due = firstDueDateForRule(rule, new Date());

    if (habit) {
      await updateTx(habit.id, {
        title: t,
        repeat_rule: ruleStr,
        time_slot: slot,
        next_due_date: due,
      });
    } else {
      await createTx({
        title: t,
        category: "next_action",
        status: "active",
        time_slot: slot,
        repeat_rule: ruleStr,
        next_due_date: due,
      });
    }
    onClose();
  }

  return (
    <Modal title={habit ? "编辑习惯" : "新建习惯"} onClose={onClose} className="modal-habit-form">
      <form className="habit-form" onSubmit={(e) => void handleSave(e)}>
        <label className="field">
          <span>名字</span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="例如：健身"
            autoFocus
            maxLength={200}
          />
        </label>

        <div className="field">
          <span>频率</span>
          <SegmentedControl
            ariaLabel="习惯频率模式"
            stretch
            value={mode}
            onChange={setMode}
            options={[
              { value: "count", label: "每周期做几次" },
              { value: "calendar", label: "固定哪几天" },
            ]}
          />

          {mode === "count" ? (
            <div className="habit-sub-row">
              <SegmentedControl
                ariaLabel="周期"
                stretch
                value={countPeriod}
                onChange={setCountPeriod}
                options={[
                  { value: "daily", label: "每天" },
                  { value: "weekly_count", label: "每周" },
                  { value: "monthly_count", label: "每月" },
                ]}
              />
              {countPeriod !== "daily" && (
                <div className="habit-count-input">
                  <input
                    type="number"
                    min={1}
                    max={countPeriod === "weekly_count" ? 7 : 31}
                    value={countVal}
                    onChange={(e) => setCountVal(Number(e.target.value))}
                  />
                  <span>次</span>
                </div>
              )}
            </div>
          ) : (
            <div className="habit-sub-row">
              <SegmentedControl
                ariaLabel="固定周期"
                stretch
                value={calPeriod}
                onChange={setCalPeriod}
                options={[
                  { value: "weekly_days", label: "每周" },
                  { value: "monthly_days", label: "每月" },
                ]}
              />
              {calPeriod === "weekly_days" ? (
                <div className="habit-weekdays">
                  {WEEKDAYS.map((w) => (
                    <button
                      key={w.v}
                      type="button"
                      className={`habit-day-btn ${weekDays.includes(w.v) ? "active" : ""}`}
                      onClick={() => toggleWeekday(w.v)}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="habit-count-input">
                  <input
                    type="text"
                    value={monthDaysText}
                    onChange={(e) => setMonthDaysText(e.target.value)}
                    placeholder="1,15"
                  />
                  <span>号</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="field">
          <span>时段</span>
          <SegmentedControl
            ariaLabel="习惯时段"
            stretch
            value={slot}
            onChange={setSlot}
            options={SLOTS.map((s) => ({ value: s, label: TIME_SLOT_LABELS[s] }))}
          />
        </div>

        <div className="ui-modal-footer">
          <div className="ui-modal-footer-left" />
          <div className="ui-modal-footer-right">
            <button type="button" className="btn-ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn-primary" disabled={!title.trim()}>
              保存
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
