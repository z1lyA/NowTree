// 1.8.0：Dates 一级视图容器。
// 内部采用 SegmentedControl 分页，优先上线 Countdowns，为 v1.9.0 的 Calendar 分页预留原位槽位并记忆偏好。
import { useState } from "react";
import { useCountdownStore } from "../store/useCountdownStore";
import { useDatesTab, type DatesTab } from "../utils/datesPrefs";
import CountdownsPanel from "./CountdownsPanel";
import SegmentedControl from "./common/SegmentedControl";
import Icon from "./common/Icon";

// v1.9.0 解锁硬时间月历时只需将此标记置为 true 并挂载 CalendarPanel
const CALENDAR_ENABLED = false;

export default function DatesView() {
  const count = useCountdownStore((s) => s.items.length);
  const [savedTab, setSavedTab] = useDatesTab();
  const [createSeq, setCreateSeq] = useState(0);

  const activeTab: DatesTab = CALENDAR_ENABLED ? savedTab : "countdowns";

  return (
    <section className="view dates-view">
      <header className="view-header ui-view-header">
        <div className="ui-view-header-left">
          <h2>Dates</h2>
          <span className="count-badge">{count}</span>
        </div>
        <div className="ui-view-header-tools dates-header-tools">
          <SegmentedControl<DatesTab>
            ariaLabel="Dates 分页"
            size="sm"
            value={activeTab}
            onChange={(next) => {
              if (!CALENDAR_ENABLED && next === "calendar") return;
              setSavedTab(next);
            }}
            options={[
              { value: "countdowns", label: "Countdowns" },
              {
                value: "calendar",
                label: CALENDAR_ENABLED ? "Calendar" : "Calendar · v1.9",
                disabled: !CALENDAR_ENABLED,
                title: CALENDAR_ENABLED ? "硬时间月历" : "v1.9.0 开放硬时间月历",
              },
            ]}
          />
          {activeTab === "countdowns" && (
            <button
              type="button"
              className="btn-primary ui-create-btn"
              onClick={() => setCreateSeq((n) => n + 1)}
            >
              <Icon name="add" size={14} strokeWidth={2.2} />
              新建
            </button>
          )}
        </div>
      </header>

      <CountdownsPanel createSeq={createSeq} />
    </section>
  );
}
