// 1.8.0：Tauri SQLite 版倒数日仓储实现（统一把 IPC 错误归一为 Error 实例）。
import { invoke } from "@tauri-apps/api/core";
import type { Countdown } from "../types/countdown";
import type {
  CountdownOrderUpdate,
  CountdownPatch,
  CountdownRepository,
  NewCountdownInput,
} from "./countdownRepository";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    if (e instanceof Error) throw e;
    if (typeof e === "string") throw new Error(e);
    try {
      throw new Error(JSON.stringify(e));
    } catch {
      throw new Error(String(e));
    }
  }
}

export class TauriCountdownRepository implements CountdownRepository {
  list(): Promise<Countdown[]> {
    return call<Countdown[]>("list_countdowns");
  }

  create(input: NewCountdownInput): Promise<Countdown> {
    return call<Countdown>("create_countdown", { input });
  }

  update(id: number, patch: CountdownPatch): Promise<Countdown> {
    return call<Countdown>("update_countdown", { id, patch });
  }

  hardDelete(id: number): Promise<Countdown | null> {
    return call<Countdown | null>("delete_countdown", { id });
  }

  restore(row: Countdown): Promise<void> {
    return call<void>("restore_countdown", { row });
  }

  reorder(updates: CountdownOrderUpdate[]): Promise<void> {
    return call<void>("reorder_countdowns", { updates });
  }

  reassignCategory(fromCategory: string, toCategory: string): Promise<number> {
    return call<number>("reassign_countdown_category", { fromCategory, toCategory });
  }
}
