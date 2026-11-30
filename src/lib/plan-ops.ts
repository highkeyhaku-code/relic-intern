/**
 * 計画の変更操作（PlanOperation）を扱う純粋関数
 * - repository（反映）と画面（下書きプレビュー）の両方で同じロジックを使う
 */
import { emptyEnvironment, type GeneratedStep, type PlanOperation, type Step } from "@/types/domain";

export type StepChange = "added" | "modified" | "removed" | "moved";

export interface PreviewStep extends Step {
  change?: StepChange;
  /** 修正前の値（差分表示用） */
  previous?: Pick<Step, "title" | "description" | "work_type" | "estimated_minutes">;
}

function newStep(projectId: string, id: string, g: GeneratedStep, isDraft: boolean): Step {
  return {
    id,
    project_id: projectId,
    order_index: 0,
    title: g.title,
    description: g.description,
    work_type: g.work_type,
    reference_urls: g.reference_urls ?? [],
    estimated_minutes: g.estimated_minutes ?? null,
    is_draft: isDraft,
    status: "pending",
    environment: emptyEnvironment(),
    resume_note: null,
    started_at: null,
    completed_at: null,
    created_at: new Date().toISOString(),
  };
}

function insertAfter<T extends { id: string }>(list: T[], item: T, afterId: string | null) {
  if (afterId === null) return [item, ...list];
  const i = list.findIndex((x) => x.id === afterId);
  if (i === -1) return [...list, item];
  return [...list.slice(0, i + 1), item, ...list.slice(i + 1)];
}

/** 変更できない操作を検出（完了済みの工程は触らない、進行中の工程は削除しない） */
export function validateOperations(steps: Step[], ops: PlanOperation[]): string[] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const errors: string[] = [];
  for (const op of ops) {
    if (op.type === "add") continue;
    const s = byId.get(op.step_id);
    if (!s) {
      errors.push("対象の工程が見つかりません");
      continue;
    }
    if (s.status === "done") errors.push(`完了済みの工程「${s.title}」は変更できません`);
    if (op.type === "remove" && s.status === "in_progress") errors.push(`進行中の工程「${s.title}」は削除できません`);
  }
  return errors;
}

/** 操作を適用した新しい工程リストを返す（order_index は振り直し） */
export function applyOperations(steps: Step[], ops: PlanOperation[], opts: { projectId: string; isDraft: boolean; idFor?: (op: PlanOperation & { type: "add" }) => string }): Step[] {
  let list = steps.map((s) => ({ ...s }));
  for (const op of ops) {
    switch (op.type) {
      case "add":
        list = insertAfter(list, newStep(opts.projectId, opts.idFor?.(op) ?? op.temp_id, op.step, opts.isDraft), resolveAfter(op.after_step_id, ops, opts));
        break;
      case "update":
        list = list.map((s) => {
          if (s.id !== op.step_id) return s;
          // 作業環境は "environment" 操作で変える（update では触らない）
          // eslint-disable-next-line @typescript-eslint/no-unused-vars
          const { environment: _ignored, ...patch } = op.patch;
          return { ...s, ...patch, reference_urls: patch.reference_urls ?? s.reference_urls };
        });
        break;
      case "remove":
        list = list.filter((s) => s.id !== op.step_id);
        break;
      case "environment":
        list = list.map((s) => (s.id === op.step_id ? { ...s, environment: { ...emptyEnvironment(), ...op.environment } } : s));
        break;
      case "move": {
        const s = list.find((x) => x.id === op.step_id);
        if (!s) break;
        list = insertAfter(
          list.filter((x) => x.id !== op.step_id),
          s,
          resolveAfter(op.after_step_id, ops, opts)
        );
        break;
      }
    }
  }
  return list.map((s, i) => ({ ...s, order_index: i }));
}

/** after_step_id が同じ変更案内の追加工程（temp_id）を指す場合、実IDに読み替える */
function resolveAfter(afterId: string | null, ops: PlanOperation[], opts: { idFor?: (op: PlanOperation & { type: "add" }) => string }) {
  if (!afterId || !opts.idFor) return afterId;
  const add = ops.find((o): o is PlanOperation & { type: "add" } => o.type === "add" && o.temp_id === afterId);
  return add ? opts.idFor(add) : afterId;
}

/** 下書きプレビュー：削除予定の工程も残したまま、変更箇所に印を付ける */
export function previewOperations(steps: Step[], ops: PlanOperation[], projectId: string): PreviewStep[] {
  const removed = new Set(ops.filter((o) => o.type === "remove").map((o) => (o as { step_id: string }).step_id));
  const updated = new Set(ops.filter((o) => o.type === "update" || o.type === "environment").map((o) => (o as { step_id: string }).step_id));
  const moved = new Set(ops.filter((o) => o.type === "move").map((o) => (o as { step_id: string }).step_id));
  const original = new Map(steps.map((s) => [s.id, s]));
  const applied = applyOperations(
    steps,
    ops.filter((o) => o.type !== "remove"),
    { projectId, isDraft: true }
  );
  return applied.map<PreviewStep>((s) => {
    const before = original.get(s.id);
    if (!before) return { ...s, is_draft: true, change: "added" };
    if (removed.has(s.id)) return { ...s, is_draft: true, change: "removed" };
    if (updated.has(s.id))
      return {
        ...s,
        is_draft: true,
        change: "modified",
        previous: { title: before.title, description: before.description, work_type: before.work_type, estimated_minutes: before.estimated_minutes },
      };
    if (moved.has(s.id)) return { ...s, is_draft: true, change: "moved" };
    return s;
  });
}

/** 変更内容を人が読める短い文にする（チャットのカード表示用） */
/** 作業環境の変更内容を短い文に（ツール名は呼び出し側から渡す） */
export function describeEnvironment(env: PlanOperation & { type: "environment" }, toolName: (id: string) => string): string {
  const e = env.environment;
  const items = [...e.app_ids.map(toolName), ...e.open_urls.map((u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } })];
  if (items.length === 0) return "何も開かない";
  const layout = e.window_layout === "split" ? "左右に並べる" : e.window_layout === "focus" ? "大きく表示" : "開くだけ";
  const browser = e.browser_mode === "tabs" ? "・ページはタブでまとめる" : e.browser_mode === "windows" ? "・ページは別ウィンドウ" : "";
  return `${items.join("・")}を開いて${layout}${browser}${e.hide_others ? "・他のウィンドウは最小化" : ""}`;
}

export function describeOperations(steps: Step[], ops: PlanOperation[], toolName: (id: string) => string = () => "ツール"): { kind: StepChange; text: string }[] {
  const byId = new Map(steps.map((s) => [s.id, s]));
  const addTitles = new Map(ops.filter((o) => o.type === "add").map((o) => [(o as { temp_id: string }).temp_id, (o as { step: GeneratedStep }).step.title]));
  // 同じ変更案で名前が変わる工程は、変更後の名前で呼ぶ
  const renamed = new Map(ops.filter((o) => o.type === "update" && o.patch.title).map((o) => [(o as { step_id: string }).step_id, (o as { patch: GeneratedStep }).patch.title]));
  const name = (id: string | null) => (id === null ? null : renamed.get(id) ?? byId.get(id)?.title ?? addTitles.get(id) ?? "工程");
  return ops.map((op) => {
    switch (op.type) {
      case "add": {
        const after = name(op.after_step_id);
        return { kind: "added", text: `「${op.step.title}」を${after ? `「${after}」の後に` : "先頭に"}追加` };
      }
      case "update": {
        const s = byId.get(op.step_id);
        const parts: string[] = [];
        if (op.patch.title && op.patch.title !== s?.title) parts.push(`名前→「${op.patch.title}」`);
        if (op.patch.work_type && op.patch.work_type !== s?.work_type) parts.push(op.patch.work_type === "pc" ? "PC作業に" : "オフライン作業に");
        if (op.patch.estimated_minutes !== undefined && op.patch.estimated_minutes !== s?.estimated_minutes) parts.push(`目安${op.patch.estimated_minutes}分に`);
        if (op.patch.description && parts.length === 0) parts.push("説明を更新");
        return { kind: "modified", text: `「${s?.title}」を修正（${parts.join("・") || "内容を更新"}）` };
      }
      case "remove":
        return { kind: "removed", text: `「${name(op.step_id)}」を削除` };
      case "move": {
        const after = name(op.after_step_id);
        return { kind: "moved", text: `「${name(op.step_id)}」を${after ? `「${after}」の後へ` : "先頭へ"}移動` };
      }
      case "environment":
        return { kind: "modified", text: `「${name(op.step_id)}」の作業環境：${describeEnvironment(op, toolName)}` };
    }
  });
}
