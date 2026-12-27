// 2.0：统一的确认弹窗（危险删除 / 导入覆盖 / 关闭确认等）。
// 复用 Modal 外壳；确认类弹窗按规范禁止点遮罩关闭（closeOnMask=false），
// Footer 右侧为「取消 + 确认」，左侧留给可选的辅助内容。
import type { ReactNode } from "react";
import Modal from "./Modal";

export interface ConfirmModalProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  onClose?: () => void; // 标题栏 × / Esc 回调（默认同 onCancel；如关闭确认需区分「取消关闭」与「最小化到托盘」）
  cancelLabel?: string;
  tone?: "danger" | "primary"; // danger：不可逆/破坏性操作；primary：普通确认
  footerLeft?: ReactNode; // Footer 左侧辅助内容（如「不再提示」）
  busy?: boolean; // 执行中禁用确认按钮，防止重复提交
}

export default function ConfirmModal({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  onClose,
  cancelLabel = "取消",
  tone = "danger",
  footerLeft,
  busy = false,
}: ConfirmModalProps) {
  return (
    <Modal title={title} onClose={onClose ?? onCancel} closeOnMask={false}>
      <div className="ui-confirm-message">{message}</div>
      <div className="ui-modal-footer">
        <div className="ui-modal-footer-left">{footerLeft}</div>
        <div className="ui-modal-footer-right">
          <button type="button" className="btn-ghost" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={tone === "danger" ? "btn-danger ui-confirm-danger" : "btn-primary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
