/** フェーズ4：ウィンドウの並べ方（画面からはみ出さない・重ならない） */
import { describe, expect, it } from "vitest";
import { layoutRects, type Rect } from "../../electron/layout";

const area: Rect = { x: 0, y: 0, width: 1536, height: 816 }; // 1920x1080・拡大率125%・タスクバーあり の作業領域（DIP）
const inside = (r: Rect, a: Rect) => r.x >= a.x && r.y >= a.y && r.x + r.width <= a.x + a.width && r.y + r.height <= a.y + a.height;
const overlap = (p: Rect, q: Rect) => p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height;

describe("layoutRects", () => {
  for (const n of [1, 2, 3, 4, 6]) {
    it(`${n}個を左右に並べても、作業領域からはみ出さず重ならない`, () => {
      const rects = layoutRects(area, "split", n);
      expect(rects.length).toBe(Math.min(n, 4));
      for (const r of rects) expect(inside(r, area)).toBe(true);
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) expect(overlap(rects[i], rects[j])).toBe(false);
    });
  }

  it("2個なら左右ぴったり半分ずつ（隙間なし）", () => {
    const [l, r] = layoutRects(area, "split", 2);
    expect(l).toEqual({ x: 0, y: 0, width: 768, height: 816 });
    expect(r).toEqual({ x: 768, y: 0, width: 768, height: 816 });
  });

  it("作業領域がずれていても（タスクバーが左・上、2枚目のモニター）その中に収める", () => {
    const shifted: Rect = { x: 1920, y: 40, width: 1280, height: 984 };
    for (const r of layoutRects(shifted, "split", 3)) expect(inside(r, shifted)).toBe(true);
  });

  it("focus は1つだけを作業領域いっぱいに", () => {
    expect(layoutRects(area, "focus", 3)).toEqual([area]);
  });

  it("none は並べない", () => {
    expect(layoutRects(area, "none", 3)).toEqual([]);
  });
});
