import { useTxStore } from "../store/useTxStore";
import type { Transaction } from "../types/transaction";
import { nextTogglePatch } from "../services/transactionService";
import IconButton from "./common/IconButton";

// 复用于 GenericListView(Waiting/Someday) / ProjectListView(子项) / EditModal：
// 切换「是否展示在 Next」(show_in_next)。
// 2.0：列表行传入 iconOnly，以无边框箭头图标呈现；已加入态挂 .is-in-next 微亮常显，
//      未加入态随 .tx-actions 在 hover / :focus-within 显出。
export default function NextToggleButton({
  t,
  iconOnly = false,
  onBeforeToggle,
}: {
  t: Transaction;
  iconOnly?: boolean;
  // 切换前的副作用钩子（如先关掉行内状态）
  onBeforeToggle?: () => void;
}) {
  const updateTx = useTxStore((s) => s.updateTx);
  // 关键：从 store 取实时值，而非依赖父组件传入的 t（EditModal 场景 t 为打开时快照）。
  const live = useTxStore((s) => s.active.find((x) => x.id === t.id)?.show_in_next);
  const showInNext = live ?? t.show_in_next;
  const label = showInNext ? "移出 Next" : "加入 Next";

  if (iconOnly) {
    return (
      <IconButton
        label={label}
        title={showInNext ? "已在 Next，点击移出" : "加入 Next"}
        icon="addToNext"
        size="sm"
        active={showInNext}
        className={showInNext ? "tx-next-pin is-in-next" : "tx-next-pin"}
        onClick={(e) => {
          e.stopPropagation();
          // 鼠标点击移出/加入 Next 后立即失焦，避免按钮残留焦点触发父行 :focus-within 常亮。
          if (e.detail > 0) e.currentTarget.blur();
          onBeforeToggle?.();
          updateTx(t.id, nextTogglePatch(!showInNext));
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={`btn-ghost ${showInNext ? "on" : ""}`}
      onClick={(e) => {
        e.stopPropagation();
        onBeforeToggle?.();
        updateTx(t.id, nextTogglePatch(!showInNext));
      }}
    >
      {showInNext ? "已在 Next" : "加入 Next"}
    </button>
  );
}
