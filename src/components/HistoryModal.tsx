// 1.1.11：历史大弹窗（只读）。替代原 TrashModal，入口位于 ☰ 菜单。
// 展示所有 status='completed' 记录（含未归档），按天分组（最新在上），
// 支持标题模糊搜索、最近 30 天 / 今年切换、包含习惯开关（与 1.4.0 Stats 共享）与导出年表 Markdown。
import { useEffect, useMemo, useState } from "react";
import Modal from "./common/Modal";
import { useTxStore } from "../store/useTxStore";
import { transactionRepo } from "../data";
import {
  chronicleDefaultFileName,
  filterHistory,
  formatChronicleMarkdown,
  groupHistoryByDay,
  type HistoryRange,
} from "../services/historyService";
import { loadIncludeHabits, saveIncludeHabits } from "../utils/historyPrefs";
import { showToast } from "../toast";

interface HistoryModalProps {
  onClose: () => void;
}

export default function HistoryModal({ onClose }: HistoryModalProps) {
  const history = useTxStore((s) => s.history);
  const loadHistory = useTxStore((s) => s.loadHistory);
  const [range, setRange] = useState<HistoryRange>("30d");
  const [query, setQuery] = useState("");
  const [includeHabits, setIncludeHabits] = useState<boolean>(() => loadIncludeHabits());
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  // 当前列表（受时间范围 + 习惯开关 + 搜索词过滤）
  const filtered = useMemo(
    () => filterHistory(history, { range, includeHabits, query }),
    [history, range, includeHabits, query],
  );

  // 导出年表范围：跟随时间范围 + 习惯开关，忽略搜索框关键词
  const exportScope = useMemo(
    () => filterHistory(history, { range, includeHabits, query: "" }),
    [history, range, includeHabits],
  );

  const dayGroups = useMemo(() => groupHistoryByDay(filtered), [filtered]);

  function toggleHabits(checked: boolean) {
    setIncludeHabits(checked);
    saveIncludeHabits(checked);
  }

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const now = new Date();
      const md = formatChronicleMarkdown(exportScope, range, now);
      const name = chronicleDefaultFileName(range, now);
      const res = await transactionRepo.exportMarkdown(name, md);
      showToast(res === "cancelled" ? "已取消导出" : "年表已导出");
    } catch (e) {
      showToast("导出失败：" + (e instanceof Error ? e.message : String(e)));
    } finally {
      setExporting(false);
    }
  }

  return (
    <Modal
      title="历史"
      onClose={onClose}
      className="modal-history"
      closeOnMask
      titleExtra={<span className="count-badge">{filtered.length}</span>}
      headerActions={
        <button
          type="button"
          className="btn-secondary history-export-btn"
          onClick={() => void handleExport()}
          disabled={exporting || exportScope.length === 0}
        >
          导出年表
        </button>
      }
    >
      <div className="history-bar">
        <input
          className="history-search"
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索标题…"
          aria-label="搜索历史标题"
        />
        <div className="history-seg" role="tablist" aria-label="时间范围">
          <button
            type="button"
            className={`history-seg-btn ${range === "30d" ? "active" : ""}`}
            onClick={() => setRange("30d")}
          >
            最近 30 天
          </button>
          <button
            type="button"
            className={`history-seg-btn ${range === "year" ? "active" : ""}`}
            onClick={() => setRange("year")}
          >
            今年
          </button>
        </div>
        <label className="history-habit-toggle">
          <input
            type="checkbox"
            checked={includeHabits}
            onChange={(e) => toggleHabits(e.target.checked)}
          />
          <span>包含习惯</span>
        </label>
      </div>

      <div className="history-panel sub-panel">
        {dayGroups.length === 0 ? (
          <div className="empty">
            {query.trim() ? "无匹配记录" : "暂无完成记录"}
          </div>
        ) : (
          dayGroups.map((group) => (
            <div key={group.dayKey} className="history-day">
              <div className="history-day-head">{group.headerText}</div>
              <ul className="history-list">
                {group.items.map(({ tx, timeText, categoryText }) => (
                  <li key={tx.id} className="history-row">
                    <span className="history-time">{timeText}</span>
                    <span className="history-title" title={tx.title}>
                      {tx.title}
                    </span>
                    <span className="history-cat">{categoryText}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
