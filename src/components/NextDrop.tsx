// 1.5.0：拖拽「加入 Next」悬浮投递口（纯图标，零文字，复用垃圾桶同款圆形悬浮样式）。
// 仅当拖动可透出到 Next 的事务（Waiting / Someday / Project 子任务）时才显形；只做加入，不做移除。
import { useTxStore } from "../store/useTxStore";

export default function NextDrop() {
  const dragActive = useTxStore((s) => s.dragActive);
  const showNext = useTxStore((s) => s.dragShowNext);
  const onNext = useTxStore((s) => s.dragOnNext);
  if (!dragActive || !showNext) return null;
  return (
    <div
      className={"trash-drop" + (onNext ? " trash-drop-over" : "")}
      data-next-drop
      aria-hidden="true"
      title="加入 Next"
    >
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </div>
  );
}
