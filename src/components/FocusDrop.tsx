// 1.3.0：最小启动投递口。复用垃圾桶同款圆形悬浮样式（中心对称），仅更换图标；
// 仅当「最小启动窗口已打开」且「正在拖拽」时才渲染。
import { useTxStore } from "../store/useTxStore";

export default function FocusDrop({ focusOpen }: { focusOpen: boolean }) {
  const dragActive = useTxStore((s) => s.dragActive);
  const onFocus = useTxStore((s) => s.dragOnFocus);
  if (!focusOpen || !dragActive) return null;
  return (
    <div
      className={"trash-drop" + (onFocus ? " trash-drop-over" : "")}
      data-focus-drop
      aria-hidden="true"
      title="投入最小启动"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
      </svg>
    </div>
  );
}
