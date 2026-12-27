// 0.1.20 / 2.0：数据管理弹窗（备份与恢复，从左侧齿轮菜单进入）。
// 导出 / 导入逻辑复用 App 的 handleExport / handleImport（经 Tauri 系统文件选择器）。
import Modal from "./common/Modal";
import Icon from "./common/Icon";

interface DataModalProps {
  onExport: () => void;
  onImport: () => void;
  onReset: () => void;
  onClose: () => void;
}

export default function DataModal({ onExport, onImport, onReset, onClose }: DataModalProps) {
  return (
    <Modal title="数据管理" onClose={onClose} closeOnMask>
      <div className="data-actions">
        <button type="button" className="btn-primary data-btn" onClick={onExport}>
          <Icon name="export" size={16} />
          <span>导出备份</span>
        </button>
        <button type="button" className="btn-ghost data-btn" onClick={onImport}>
          <Icon name="import" size={16} />
          <span>导入备份</span>
        </button>
        <button type="button" className="btn-danger" onClick={onReset}>
          清空数据
        </button>
      </div>
      <p className="muted data-warn">
        <Icon name="warning" size={14} className="data-warn-icon" />
        <span>导入将<strong>覆盖当前全部数据</strong>，清空将<strong>永久删除全部事务（含历史）</strong>，均不可撤销。</span>
      </p>
    </Modal>
  );
}
