import { describe, it, expect } from "vitest";
import { hitSlotIndex, moveIndex, type SlotRect } from "./useCardDrag";

describe("useCardDrag moveIndex", () => {
  it("向后与向前移动槽位顺序正确且不修改原数组", () => {
    const origin = [10, 20, 30, 40];
    expect(moveIndex(origin, 0, 2)).toEqual([20, 30, 10, 40]);
    expect(moveIndex(origin, 3, 1)).toEqual([10, 40, 20, 30]);
    expect(origin).toEqual([10, 20, 30, 40]);
  });

  it("相同索引或越界时返回原数组", () => {
    const origin = [1, 2, 3];
    expect(moveIndex(origin, 1, 1)).toBe(origin);
    expect(moveIndex(origin, -1, 1)).toBe(origin);
    expect(moveIndex(origin, 0, 9)).toBe(origin);
  });
});

describe("useCardDrag hitSlotIndex", () => {
  const slots: SlotRect[] = [
    { left: 0, right: 248, top: 0, bottom: 120 },
    { left: 260, right: 508, top: 0, bottom: 120 },
  ];

  it("精确落入卡片矩形时返回对应槽位", () => {
    expect(hitSlotIndex(100, 60, slots)).toBe(0);
    expect(hitSlotIndex(320, 60, slots)).toBe(1);
  });

  it("落在 12px 卡片间隙时按就近边界吸附，跨中线即换位", () => {
    expect(hitSlotIndex(253, 60, slots)).toBe(0);
    expect(hitSlotIndex(255, 60, slots)).toBe(1);
  });

  it("远离网格超过吸附阈值时返回 null", () => {
    expect(hitSlotIndex(700, 60, slots)).toBeNull();
    expect(hitSlotIndex(100, 200, slots)).toBeNull();
  });
});
