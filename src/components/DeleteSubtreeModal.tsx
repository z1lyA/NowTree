// 1.1.11：带子树 Project 的单条删除确认框（ProjectListView / EditModal 共用）。
import Modal from "./common/Modal";

interface DeleteSubtreeModalProps {
  title?: string;
  descendantCount: number;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteSubtreeModal({
  title,
  descendantCount,
  onCancel,
  onConfirm,
}: DeleteSubtreeModalProps) {
  return (
    <Modal title="删除项目" onClose={onCancel}>
      <div className="close-confirm">
        <p className="close-confirm-tip">
          {title ? (
            <>连同 <strong>{descendantCount}</strong> 个子任务一起删除「{title}」？</>
          ) : (
            <>连同 <strong>{descendantCount}</strong> 个子任务一起删除？</>
          )}
        </p>
        <div className="close-confirm-actions">
          <button type="button" className="btn-ghost" onClick={onCancel}>
            取消
          </button>
          <button type="button" className="btn-danger" onClick={onConfirm}>
            删除
          </button>
        </div>
      </div>
    </Modal>
  );
}
