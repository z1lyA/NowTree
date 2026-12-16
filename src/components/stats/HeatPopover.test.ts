import { describe, it, expect } from "vitest";
import { inSafeCorridor } from "./HeatPopover";

describe("inSafeCorridor 安全走廊（防止穿过下方相邻格子时拽走浮层）", () => {
  const anchor = { left: 200, right: 240, top: 200, bottom: 230 };
  const popBelow = { left: 200, right: 464, top: 233, bottom: 410 };

  it("在浮层内部时返回 true", () => {
    expect(inSafeCorridor(300, 300, anchor, popBelow)).toBe(true);
  });

  it("在锚点底边到浮层顶边的梯形走廊内（哪怕落到正下方相邻格子区域）返回 true", () => {
    expect(inSafeCorridor(220, 232, anchor, popBelow)).toBe(true);
    expect(inSafeCorridor(255, 232, anchor, popBelow)).toBe(true);
  });

  it("同行左右相邻格子（哪怕紧挨着右侧）或向上移动时返回 false，保证横向扫格子零延迟切换", () => {
    expect(inSafeCorridor(248, 225, anchor, popBelow)).toBe(false);
    expect(inSafeCorridor(180, 215, anchor, popBelow)).toBe(false);
    expect(inSafeCorridor(220, 180, anchor, popBelow)).toBe(false);
  });
});
