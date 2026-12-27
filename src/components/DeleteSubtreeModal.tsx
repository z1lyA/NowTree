// 1.1.11 / 2.0：带子树 Project 的单条删除确认框（统一复用 ConfirmModal，禁点遮罩关闭）。
import ConfirmModal from "./common/ConfirmModal";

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
    <ConfirmModal
      title="删除项目"
      message={
        title ? (
          <>连同 <strong>{descendantCount}</strong> 个子任务一起删除「{title}」？</>
        ) : (
          <>连同 <strong>{descendantCount}</strong> 个子任务一起删除？</>
        )
      }
      confirmLabel="删除"
      tone="danger"
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
