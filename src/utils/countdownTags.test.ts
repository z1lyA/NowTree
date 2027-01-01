import { describe, it, expect } from "vitest";
import {
  DEFAULT_COUNTDOWN_TAGS,
  makeTagId,
  resolveCountdownTag,
} from "./countdownTags";

describe("countdownTags", () => {
  it("新标签优先沿用可读名称作为 id，冲突时自动加后缀", () => {
    expect(makeTagId("旅行", DEFAULT_COUNTDOWN_TAGS)).toBe("旅行");
    expect(
      makeTagId("旅行", [...DEFAULT_COUNTDOWN_TAGS, { id: "旅行", label: "旅行", color: "accent" }]),
    ).toBe("旅行-2");
    expect(makeTagId("birthday", DEFAULT_COUNTDOWN_TAGS)).toBe("birthday-2");
  });

  it("解析未知标签 id 时返回中性灰原样兜底（兼容跨设备备份导入）", () => {
    expect(resolveCountdownTag("birthday", DEFAULT_COUNTDOWN_TAGS)).toMatchObject({
      id: "birthday",
      label: "生日",
      color: "warn",
    });
    expect(resolveCountdownTag("房租账单", DEFAULT_COUNTDOWN_TAGS)).toEqual({
      id: "房租账单",
      label: "房租账单",
      color: "neutral",
    });
  });
});
