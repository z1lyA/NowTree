// 列表视图共用的「工具栏动作」收口（0.1.20，B3 重构）。
// 1.1.11：
//   - 一键清理改名「归档」：写 archived_at 移出工作视图（留在历史），撤销条「已归档 N 项 · 撤销」；
//     Next 视图下对已完成 Project 子任务仅撤出 Next（show_in_next=false），撤销一并还原。
//   - 批量删除改为物理删除 + 5 秒快照撤销条（restoreSnapshots）。
//   - 含子树 Project 移动离开 Project 时直接拦截（不再释放进回收站）。
import { useTxStore } from "../store/useTxStore";
import type { Category, Transaction } from "../types/transaction";
import { buildCategoryPatch, mergeSnapshotsForRestore } from "../services/transactionService";
import { playClearSound } from "../utils/clearSound";
import { showToast } from "../toast";

export interface ListActionsConfig {
  selected: Set<number>;
  setSelected: (s: Set<number>) => void;
  selMode: boolean;
  setSelMode: (b: boolean) => void;
  // 需要写入 archived_at 的已完成 id（Project 只含整体已完成项目及其子树）
  getCompletedIds: () => number[];
  // 1.1.11（Q9）：Next 视图专用——已完成但属于 Project 子任务的 id，只撤出 Next 不单独归档
  getDemoteFromNextIds?: () => number[];
  // 对一组 id 执行物理删除并返回被删快照列表
  deleteSelected: (ids: number[]) => Promise<Transaction[]>;
  // 移动前拦截：返回 { movable, blocked }
  filterMovable?: (ids: number[]) => { movable: number[]; blocked: number[] };
  onMoved?: (blocked: number[]) => void;
}

export function useListActions(cfg: ListActionsConfig) {
  const { reorder, updateTx, active, archiveIds, unarchiveIds, restoreSnapshots } = useTxStore();

  const completedIds = cfg.getCompletedIds();
  const demoteIds = cfg.getDemoteFromNextIds ? cfg.getDemoteFromNextIds() : [];
  const cleanCount = completedIds.length + demoteIds.length;

  function applySort(sortedIds: number[]) {
    reorder(sortedIds);
  }

  // 归档（原一键清理）：写入 archived_at 移出工作视图，5 秒内可撤销。
  async function cleanCompleted() {
    const toArchive = cfg.getCompletedIds();
    const toDemote = cfg.getDemoteFromNextIds ? cfg.getDemoteFromNextIds() : [];
    const total = toArchive.length + toDemote.length;
    if (total === 0) return;

    // 记下撤出 Next 前的 time_slot，撤销时一并还原
    const demotePrev = toDemote.map((id) => {
      const t = active.find((x) => x.id === id);
      return { id, time_slot: t?.time_slot ?? "none" };
    });

    if (toArchive.length > 0) {
      await archiveIds(toArchive);
    }
    for (const item of demotePrev) {
      await updateTx(item.id, { show_in_next: false, time_slot: "none" });
    }
    cfg.setSelected(new Set());
    playClearSound();

    showToast(`已归档 ${total} 项`, {
      label: "撤销",
      onClick: () => {
        void (async () => {
          try {
            if (toArchive.length > 0) {
              await unarchiveIds(toArchive);
            }
            for (const item of demotePrev) {
              await updateTx(item.id, { show_in_next: true, time_slot: item.time_slot });
            }
            showToast(`已恢复 ${total} 项`);
          } catch {
            showToast("撤销归档失败，请重试");
          }
        })();
      },
    });
  }

  // 批量删除：直接物理删除 + 5 秒快照撤销条，删完退出多选。
  async function batchDelete() {
    const ids = [...cfg.selected];
    if (ids.length === 0) return;
    const snapshots = mergeSnapshotsForRestore([await cfg.deleteSelected(ids)]);
    cfg.setSelected(new Set());
    cfg.setSelMode(false);
    if (snapshots.length === 0) return;

    showToast(`已删除 ${ids.length} 项`, {
      label: "撤销",
      onClick: () => {
        void (async () => {
          try {
            await restoreSnapshots(snapshots);
            showToast(`已恢复 ${ids.length} 项`);
          } catch {
            showToast("撤销失败，请稍后重试");
          }
        })();
      },
    });
  }

  // 移动到其它类别：1.1.11（Q6）含子树的 Project 移出 Project 时直接拦截。
  async function moveTo(target: Category) {
    const ids = [...cfg.selected];
    let movable = ids;
    let blocked: number[] = [];
    if (cfg.filterMovable) {
      const r = cfg.filterMovable(ids);
      movable = r.movable;
      blocked = r.blocked;
    }

    // 拦截：目标非 project 时，含子任务的父 Project 不允许移动
    if (target !== "project") {
      const allowed: number[] = [];
      let blockedProjectCount = 0;
      for (const id of movable) {
        const hasKids = active.some((t) => t.parent_id === id);
        if (hasKids) {
          blockedProjectCount++;
        } else {
          allowed.push(id);
        }
      }
      if (blockedProjectCount > 0) {
        showToast("该项目下还有子任务，请先处理后再移动");
      }
      movable = allowed;
    }

    if (movable.length === 0) {
      if (cfg.onMoved) cfg.onMoved(blocked);
      return;
    }

    for (const id of movable) {
      const t = active.find((x) => x.id === id);
      await updateTx(id, t ? buildCategoryPatch(t, target) : { category: target, clear_parent: true });
    }
    cfg.setSelected(new Set());
    cfg.setSelMode(false);
    if (cfg.onMoved) cfg.onMoved(blocked);
  }

  return { applySort, cleanCompleted, batchDelete, moveTo, completedIds, cleanCount };
}
