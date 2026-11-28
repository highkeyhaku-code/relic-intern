/**
 * ウィンドウの並べ方（純粋な計算。テスト：src/lib/layout.test.ts）
 * 画面の作業領域（タスクバーを除いた範囲）の中に、重ならず・はみ出さずに収める
 */
export type Rect = { x: number; y: number; width: number; height: number };
export type Layout = "none" | "split" | "focus";

/**
 * split：1つ目を左半分、残りを右半分に縦に積む（右側は最大3つ）
 *        2つなら左右半分ずつ、3つなら左＋右上・右下
 * focus：1つ目を作業領域いっぱいに（残りは動かさない）
 */
export function layoutRects(area: Rect, layout: Layout, count: number): Rect[] {
  if (layout === "none" || count <= 0) return [];
  const a = { x: Math.round(area.x), y: Math.round(area.y), width: Math.floor(area.width), height: Math.floor(area.height) };
  if (layout === "focus" || count === 1) return [a];
  const left = Math.floor(a.width / 2);
  const rects: Rect[] = [{ x: a.x, y: a.y, width: left, height: a.height }];
  const rest = Math.min(count - 1, 3);
  const h = Math.floor(a.height / rest);
  for (let i = 0; i < rest; i++) {
    rects.push({ x: a.x + left, y: a.y + i * h, width: a.width - left, height: i === rest - 1 ? a.height - h * i : h });
  }
  return rects;
}
