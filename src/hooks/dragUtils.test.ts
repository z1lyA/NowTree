import { describe, it, expect } from "vitest";
import { rowHalfOf, stabilizeRowHalf, nearestRowId, unshiftRowRects, type RowRect } from "./dragUtils";

// 仅测纯函数（不碰真实 DOM）。DOM 包装层 nearestRowEl 在视图里靠交互验证。
describe("rowHalfOf", () => {
  it("光标在上半 → top", () => {
    expect(rowHalfOf(100, 40, 110)).toBe("top"); // mid = 120
  });
  it("光标在下半 → bottom", () => {
    expect(rowHalfOf(100, 40, 130)).toBe("bottom");
  });
  it("恰好中线（>=mid）→ bottom", () => {
    expect(rowHalfOf(100, 40, 120)).toBe("bottom");
  });
});

describe("nearestRowId", () => {
  const rows: RowRect[] = [
    { id: 1, top: 0, height: 20 }, // mid 10
    { id: 2, top: 20, height: 20 }, // mid 30
    { id: 3, top: 40, height: 20 }, // mid 50
  ];
  it("找最近行（默认带 valid 过滤）", () => {
    const valid = new Set([1, 2, 3]);
    // 光标 Y=25 → 离 row2(mid30) 最近
    expect(nearestRowId(rows, 25, valid, 99)).toBe(2);
  });
  it("排除自身 id", () => {
    const valid = new Set([1, 2, 3]);
    // 自身=2 被排除 → 离 25 最近变 row1(mid10)
    expect(nearestRowId(rows, 25, valid, 2)).toBe(1);
  });
  it("valid 过滤掉不在集合内的行", () => {
    const valid = new Set([3]);
    // 仅 3 合法，即使离 1 更近
    expect(nearestRowId(rows, 5, valid, 99)).toBe(3);
  });
  it("全被过滤 → null", () => {
    const valid = new Set([99]);
    expect(nearestRowId(rows, 25, valid, 99)).toBeNull();
  });
  it("不等高行之间的缝隙按边缘距离平分，不被中心更近的矮行抢走", () => {
    const uneven: RowRect[] = [
      { id: 1, top: 0, height: 90 }, // 高行 [0, 90]，中心 45
      { id: 2, top: 98, height: 36 }, // 矮行 [98, 134]，中心 116
    ];
    const valid = new Set([1, 2]);
    expect(nearestRowId(uneven, 92, valid, 99)).toBe(1); // 距行 1 底边 2px < 距行 2 顶边 6px
    expect(nearestRowId(uneven, 96, valid, 99)).toBe(2); // 距行 2 顶边 2px < 距行 1 底边 6px
  });
});

describe("unshiftRowRects", () => {
  it("扣除 drag-over-top 撑开的 38px 空槽，还原未让位前的逻辑坐标", () => {
    const raw = [
      { id: 1, top: 0, height: 40, overTop: false, overBottom: false },
      { id: 2, top: 78, height: 40, overTop: true, overBottom: false }, // 被 margin-top: 38 推开
      { id: 3, top: 118, height: 40, overTop: false, overBottom: false }, // 顺带下移 38
    ];
    expect(unshiftRowRects(raw, 38)).toEqual([
      { id: 1, top: 0, height: 40 },
      { id: 2, top: 40, height: 40 },
      { id: 3, top: 80, height: 40 },
    ]);
  });

  it("扣除 drag-over-bottom 撑开的 38px 空槽，仅影响后续兄弟行", () => {
    const raw = [
      { id: 1, top: 0, height: 40, overTop: false, overBottom: true },
      { id: 2, top: 78, height: 40, overTop: false, overBottom: false },
    ];
    expect(unshiftRowRects(raw, 38)).toEqual([
      { id: 1, top: 0, height: 40 },
      { id: 2, top: 40, height: 40 },
    ]);
  });
});

describe("stabilizeRowHalf", () => {
  it("同一行中线 ±4px 内维持上次方向，跨出容差才翻转", () => {
    // 行 [100, 140]，中线 120
    expect(stabilizeRowHalf({ id: 1, half: "top" }, 1, 100, 40, 122)).toBe("top");
    expect(stabilizeRowHalf({ id: 1, half: "top" }, 1, 100, 40, 125)).toBe("bottom");
    // 换到另一行立即按当前位置判定
    expect(stabilizeRowHalf({ id: 1, half: "top" }, 2, 100, 40, 122)).toBe("bottom");
  });
});
