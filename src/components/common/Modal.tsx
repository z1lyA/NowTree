// 通用弹窗容器：遮罩 + 标题栏 + 关闭按钮 + children。
// 后续创建 / 编辑事务弹窗都复用它，避免重复遮罩与滚动锁逻辑。
// 1.1.6：默认**不允许点遮罩关闭**——点空白处误触会把刚填的内容全丢掉；
// 关闭统一走「× / Esc / 弹窗内的取消按钮」，需要放开时显式传 closeOnMask。
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { ReactNode, KeyboardEvent } from "react";
import { motion, useIsPresent } from "framer-motion";
import {
  MODAL_OVERLAY_ANIMATE,
  MODAL_OVERLAY_EXIT,
  MODAL_OVERLAY_INITIAL,
  MODAL_OVERLAY_TRANSITION,
  MODAL_PANEL_ANIMATE,
  MODAL_PANEL_EXIT,
  MODAL_PANEL_INITIAL,
  MODAL_PANEL_TRANSITION,
} from "../../utils/motion";

interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  // 是否允许 Esc 关闭；嵌套弹窗（如设置内的子弹窗）打开时，
  // 将外层弹窗的此项置 false，避免一次 Esc 把内外两层一起关掉。
  closeOnEsc?: boolean;
  // 是否允许点遮罩关闭；默认 false（1.1.6 起），只有「没有输入内容、误关也无所谓」的
  // 弹窗才建议显式打开。
  closeOnMask?: boolean;
  // 1.1.11：允许大弹窗（如 HistoryModal）覆盖容器尺寸，以及在标题栏补充徽章/操作按钮。
  className?: string;
  titleExtra?: ReactNode;
  headerActions?: ReactNode;
}

export default function Modal({
  title,
  onClose,
  children,
  onKeyDown,
  closeOnEsc = true,
  closeOnMask = false,
  className,
  titleExtra,
  headerActions,
}: ModalProps) {
  // 退场动画期间让遮罩穿透点击并停用 Esc，防止快速连按二次触发 onClose
  const isPresent = useIsPresent();

  // 0.1.13：Esc 关闭当前弹窗（编辑 / 新增 / 整理 / 快捷键 / 历史等）。
  // 批量转换模式下，ConvertModal 的 onClose 即「中断批量」，故 Esc 也会正确中断。
  useEffect(() => {
    if (closeOnEsc === false || !isPresent) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, closeOnEsc, isPresent]);

  return createPortal(
    <motion.div
      className="modal-overlay"
      style={isPresent ? undefined : { pointerEvents: "none" }}
      initial={MODAL_OVERLAY_INITIAL}
      animate={MODAL_OVERLAY_ANIMATE}
      exit={MODAL_OVERLAY_EXIT}
      transition={MODAL_OVERLAY_TRANSITION}
      onMouseDown={(e) => {
        // 1.1.6：默认不再「点遮罩即关闭」——误点空白会把已填写内容全丢掉。
        // 保留 1.0.3 的「仅直接按在遮罩本身」判断，供显式要求 closeOnMask 的弹窗使用。
        if (!closeOnMask || !isPresent) return;
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        className={className ? `modal ${className}` : "modal"}
        initial={MODAL_PANEL_INITIAL}
        animate={MODAL_PANEL_ANIMATE}
        exit={MODAL_PANEL_EXIT}
        transition={MODAL_PANEL_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          // 0.1.20：弹窗打开时，键盘事件不冒泡到 window。
          // 这样「回车」只会在弹窗内用于保存，绝不会被全局快捷键（打开 FAB 新增 / 数字切视图）拦截或冲突。
          // Esc 例外：放行给 window 上的 Esc 关闭逻辑。
          if (e.key === "Escape") return;
          e.stopPropagation();
        }}
      >
        <div className="modal-head">
          <div className="modal-head-left">
            <h3>{title}</h3>
            {titleExtra}
          </div>
          <div className="modal-head-right">
            {headerActions}
            <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">
              ×
            </button>
          </div>
        </div>
        <div className="modal-body" onKeyDown={onKeyDown}>
          {children}
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
