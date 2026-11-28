/**
 * モックAIチャット（フェーズ1）
 * ユーザーの日本語の指示をキーワードで解釈し、PlanOperation（変更案）を返す。
 * 本番では LLM に工程一覧（ID付き）と指示を渡し、同じ ChatResult 形式で返させる。
 */
import { emptyEnvironment, type GeneratedStep, type PlanOperation, type Step, type StepEnvironment, type WorkType } from "@/types/domain";
import { describeEnvironment } from "@/lib/plan-ops";
import type { ChatRequest, ChatResult } from "./types";

const KANJI: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };

function normalize(text: string) {
  return text
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/([一二三四五六七八九十])(?=\s*(?:番目|つ目|個目))/g, (c) => String(KANJI[c]))
    .trim();
}

let tempSeq = 0;
const tempId = () => `tmp-${Date.now().toString(36)}-${tempSeq++}`;

const OFFLINE_HINT = /(紙|手書き|散歩|読む|読書|考える|書き出|話す|相談|運動|買|電話|掃除|片付け|ノート)/;

interface Ctx {
  req: ChatRequest;
  steps: Step[];
  text: string;
  current: Step | undefined;
}

/** 文中で指している工程を探す（番号 → 今の工程 → 最初/最後 → 「タイトル」 → 部分一致） */
function findRefs(ctx: Ctx): Step[] {
  const { steps, text, current } = ctx;
  const refs: Step[] = [];
  const re = /(\d+)\s*(?:番目|つ目|個目)|(?:工程|ステップ|step)\s*(\d+)/gi;
  for (const m of text.matchAll(re)) {
    const n = Number(m[1] ?? m[2]);
    if (steps[n - 1]) refs.push(steps[n - 1]);
    else refs.push({ id: `missing-${n}`, order_index: n - 1 } as Step);
  }
  if (refs.length) return refs;
  if (/(今の工程|この工程|現在の工程|今の作業|これ)/.test(text) && current) return [current];
  if (/(最初の工程|一番最初|1つ目)/.test(text)) return [steps[0]];
  if (/(最後の工程|一番最後)/.test(text)) return [steps[steps.length - 1]];
  const quoted = text.match(/[「『"](.+?)[」』"]/)?.[1];
  if (quoted) {
    const hit = steps.find((s) => s.title.includes(quoted) || quoted.includes(s.title));
    if (hit) return [hit];
  }
  // タイトルの一部（2文字以上の連続一致。一番長く一致した工程。同率で複数あれば曖昧として扱わない）
  const STOP = /^(工程|作業|する|して|番目|ステップ|ください|削除|追加|変更|もっと|細か|最初|最後|分け|それ|この|その)$/;
  let best: { s: Step; len: number; tie: boolean } | null = null;
  for (const s of steps) {
    let hit = 0;
    for (let len = Math.min(s.title.length, 12); len >= 2 && !hit; len--) {
      for (let i = 0; i + len <= s.title.length; i++) {
        const sub = s.title.slice(i, i + len);
        if (!STOP.test(sub) && !/^[\x00-\x7F]{1,2}$/.test(sub) && !/^[ぁ-ん]+$/.test(sub) && text.includes(sub)) {
          hit = len;
          break;
        }
      }
    }
    if (!hit) continue;
    if (!best || hit > best.len) best = { s, len: hit, tie: false };
    else if (hit === best.len) best.tie = true;
  }
  if (best?.tie) return [];
  return best ? [best.s] : [];
}

const label = (steps: Step[], s: Step) => `${steps.findIndex((x) => x.id === s.id) + 1}番目「${s.title}」`;

function checkEditable(ctx: Ctx, s: Step, forRemove = false): string | null {
  if (s.id.startsWith("missing-")) return `${s.order_index + 1}番目の工程は見つかりませんでした（全部で${ctx.steps.length}工程です）。`;
  if (s.status === "done") return `${label(ctx.steps, s)}はもう完了しているので変更できません。これからの工程なら調整できますよ。`;
  if (forRemove && s.status === "in_progress") return `${label(ctx.steps, s)}は進行中なので削除できません。内容を軽くする・分けるなら提案できます。`;
  return null;
}

function splitStep(s: Step): { ops: PlanOperation[]; titles: string[] } {
  const total = s.estimated_minutes ?? 45;
  const parts: GeneratedStep[] = [
    { title: `${s.title}：準備する`, description: "必要な資料・道具・画面を手元にそろえる。始める前の下ごしらえだけ。", work_type: s.work_type, reference_urls: s.reference_urls, estimated_minutes: Math.max(5, Math.round(total * 0.2)) },
    { title: `${s.title}：まず15分だけ手をつける`, description: "完成度は気にせず、タイマーで15分だけ取り組む。", work_type: s.work_type, reference_urls: [], estimated_minutes: Math.max(10, Math.round(total * 0.5)) },
    { title: `${s.title}：仕上げて見直す`, description: "残りを片付け、最後にざっと見直して完了にする。", work_type: s.work_type, reference_urls: [], estimated_minutes: Math.max(5, Math.round(total * 0.3)) },
  ];
  const ops: PlanOperation[] = [{ type: "update", step_id: s.id, patch: parts[0] }];
  let after = s.id;
  for (const p of parts.slice(1)) {
    const id = tempId();
    ops.push({ type: "add", temp_id: id, after_step_id: after, step: p });
    after = id;
  }
  return { ops, titles: parts.map((p) => p.title) };
}

const DRAFT_NOTE = "\n\n変更は下書きとして表示しています。よければ「反映する」を押してください。";

/* ---------- フェーズ4：作業環境の変更（開くツール・ページ・並べ方・計画外ウィンドウ） ---------- */
const ENV_WORDS = /(作業環境|タブ|別(の)?ウィンドウ|ウィンドウ|並べ|左右|横に|大きく表示|全画面|最小化|隠して|開いて|開く|開かない|閉じ)/;

function handleEnvironment(ctx: Ctx): ChatResult | null {
  const { steps, text, current, req } = ctx;
  const tools = req.tools ?? [];
  const mentioned = tools.filter((t) => text.toLowerCase().includes(t.name.toLowerCase()));
  if (!ENV_WORDS.test(text) && mentioned.length === 0) return null;
  // 「〜を追加して」「〜を削除して」が工程の話かツールの話か：ツール名が出ていなければ工程の操作として扱う
  if (mentioned.length === 0 && !/(作業環境|タブ|ウィンドウ|並べ|左右|大きく表示|全画面|最小化|隠して)/.test(text)) return null;

  const target = findRefs(ctx)[0] ?? (req.context === "focus" || /(今の工程|この工程)/.test(text) ? current : undefined);
  if (!target) return { reply: "どの工程の作業環境を変えますか？「2番目は〜」のように番号で教えてください。", operations: [] };
  const err = checkEditable(ctx, target);
  if (err) return { reply: err, operations: [] };

  const before: StepEnvironment = { ...emptyEnvironment(), ...target.environment };
  const env: StepEnvironment = { ...before, app_ids: [...before.app_ids], open_urls: [...before.open_urls] };
  const removing = /(外して|外す|いらない|不要|削除|消して|なくして|やめて|閉じ)/.test(text);
  for (const t of mentioned) {
    if (removing) env.app_ids = env.app_ids.filter((id) => id !== t.id);
    else if (!env.app_ids.includes(t.id)) env.app_ids.push(t.id);
  }
  if (/(参考|リンク|ページ).*(開|表示)/.test(text) && !removing) {
    for (const r of target.reference_urls) if (!env.open_urls.includes(r.url)) env.open_urls.push(r.url);
  }
  if (/(何も開かない|作業環境(を|は)?(なし|空|クリア|いらない))/.test(text)) {
    env.app_ids = [];
    env.open_urls = [];
  }
  if (/タブ/.test(text)) env.browser_mode = "tabs";
  if (/(別(の)?ウィンドウ|ウィンドウ(ごと|を分け)|分けて)/.test(text)) env.browser_mode = "windows";
  if (/(並べない|開くだけ)/.test(text)) env.window_layout = "none";
  else if (/(左右|並べ|横に)/.test(text)) env.window_layout = "split";
  else if (/(大きく|全画面|最大化|1つだけ)/.test(text)) env.window_layout = "focus";
  if (/(他|ほか|それ以外|計画にない|関係ない).*(最小化|隠|しまって|片付)/.test(text)) env.hide_others = true;
  if (/(最小化しない|隠さない|そのままにして)/.test(text)) env.hide_others = false;
  const count = env.app_ids.length + env.open_urls.length;
  if (count === 0) env.window_layout = null;
  else if (!env.window_layout) env.window_layout = count >= 2 ? "split" : "focus";

  if (JSON.stringify(env) === JSON.stringify(before)) {
    return {
      reply: `${label(steps, target)}の作業環境は今のままで変更点が見つかりませんでした。\n例：「VS Code と Figma を左右に並べて」「ページはタブでまとめて」「他のウィンドウは最小化して」`,
      operations: [],
    };
  }
  const op = { type: "environment" as const, step_id: target.id, environment: env };
  const name = (id: string) => tools.find((t) => t.id === id)?.name ?? "ツール";
  return { reply: `${label(steps, target)}の作業環境を「${describeEnvironment(op, name)}」に変更します。${DRAFT_NOTE}`, operations: [op] };
}

function handle(ctx: Ctx): ChatResult {
  const { steps, text, current, req } = ctx;
  const envResult = handleEnvironment(ctx);
  if (envResult) return envResult;
  const pending = steps.filter((s) => s.status !== "done");

  /* ---------- 作業中の相談 ---------- */
  if (/(詰ま|わから|分から|進まない|難し|手が止ま|どうすれば)/.test(text)) {
    const target = findRefs(ctx)[0] ?? current ?? pending[0];
    if (target && !checkEditable(ctx, target)) {
      const { ops } = splitStep(target);
      return {
        reply: `手が止まるのは、工程がまだ大きすぎるサインかもしれません。\n「${target.title}」を3つの小さなステップに分けてみませんか？最初の「準備する」だけなら、5分で終わるはずです。${DRAFT_NOTE}`,
        operations: ops,
      };
    }
  }
  if (/(やる気|気分|だる|面倒|めんどう|しんどい|疲れ|眠)/.test(text)) {
    const target = current ?? pending[0];
    if (target) {
      return {
        reply: `そんな日もありますよね。ハードルを思い切り下げましょう。\n「${target.title}」を“5分だけやる版”にしてみます。5分やって止めてもOK、続けられたらラッキーくらいの気持ちで。${DRAFT_NOTE}`,
        operations: [
          {
            type: "update",
            step_id: target.id,
            patch: { title: `${target.title}（5分だけ）`, description: `まずは5分だけ取り組む。終わったら完了にしてOK。\n元の内容：${target.description}`, estimated_minutes: 5 },
          },
        ],
      };
    }
  }
  if (/(時間がない|時間が足りない|忙しい|急ぎ|間に合わない)/.test(text)) {
    const targets = pending.filter((s) => (s.estimated_minutes ?? 0) > 15).slice(0, 3);
    if (targets.length) {
      return {
        reply: `限られた時間で進めるために、残りの工程の目安時間を短くした版を作りました。完璧より「終わらせる」を優先しましょう。${DRAFT_NOTE}`,
        operations: targets.map((s) => ({
          type: "update" as const,
          step_id: s.id,
          patch: { estimated_minutes: Math.max(10, Math.round((s.estimated_minutes ?? 30) / 2)), description: `${s.description}（時短版：要点だけに絞る）` },
        })),
      };
    }
  }

  /* ---------- 入れ替え ---------- */
  if (/入れ替/.test(text)) {
    const refs = findRefs(ctx);
    if (refs.length >= 2) {
      const [a, b] = refs;
      const err = checkEditable(ctx, a) ?? checkEditable(ctx, b);
      if (err) return { reply: err, operations: [] };
      const ia = steps.findIndex((s) => s.id === a.id);
      const ib = steps.findIndex((s) => s.id === b.id);
      const [first, second] = ia < ib ? [a, b] : [b, a];
      const beforeFirst = steps[Math.min(ia, ib) - 1]?.id ?? null;
      return {
        reply: `${label(steps, a)}と${label(steps, b)}の順番を入れ替えます。${DRAFT_NOTE}`,
        operations: [
          { type: "move", step_id: second.id, after_step_id: beforeFirst },
          { type: "move", step_id: first.id, after_step_id: steps[Math.max(ia, ib) - 1]?.id === first.id ? second.id : steps[Math.max(ia, ib) - 1].id },
        ],
      };
    }
  }

  /* ---------- 移動 ---------- */
  if (/(移動|持ってき|先に|後回し|最初に(して|やり)|最後に(して|回))/.test(text) && !/(追加|足して|入れて|加えて)/.test(text)) {
    const ref = findRefs(ctx)[0];
    if (ref) {
      const err = checkEditable(ctx, ref);
      if (err) return { reply: err, operations: [] };
      const toEnd = /(後回し|最後)/.test(text);
      const others = steps.filter((s) => s.id !== ref.id);
      // 先頭へ＝完了済み・進行中の工程の直後（これからやる工程の最初）
      const lastStarted = [...others].reverse().find((s) => s.status !== "pending");
      const after = toEnd ? others[others.length - 1].id : lastStarted?.id ?? null;
      const currentAfter = steps[steps.findIndex((s) => s.id === ref.id) - 1]?.id ?? null;
      if (after === currentAfter) return { reply: `${label(steps, ref)}はすでに${toEnd ? "最後" : "これからやる工程の最初"}にあります。`, operations: [] };
      return {
        reply: `${label(steps, ref)}を${toEnd ? "最後" : "先頭（これからやる工程の最初）"}に移動します。${DRAFT_NOTE}`,
        operations: [{ type: "move", step_id: ref.id, after_step_id: after }],
      };
    }
  }

  /* ---------- 細かく分ける ---------- */
  if (/(細か|分けて|分割|詳しく|具体的|小さく)/.test(text)) {
    const ref =
      findRefs(ctx)[0] ??
      (req.context === "focus" ? current : undefined) ??
      [...pending].sort((a, b) => (b.estimated_minutes ?? 0) - (a.estimated_minutes ?? 0))[0];
    if (ref) {
      const err = checkEditable(ctx, ref);
      if (err) return { reply: err, operations: [] };
      const { ops, titles } = splitStep(ref);
      return {
        reply: `${label(steps, ref)}を3つに分けました。\n${titles.map((t) => `・${t}`).join("\n")}${DRAFT_NOTE}`,
        operations: ops,
      };
    }
  }

  /* ---------- 削除 ---------- */
  if (/(削除|消して|消す|いらない|不要|なくして|外して|省いて|カット)/.test(text)) {
    const refs = findRefs(ctx);
    if (!refs.length) return { reply: "どの工程を削除しますか？「3番目を削除して」のように番号で教えてください。", operations: [] };
    const errs = refs.map((r) => checkEditable(ctx, r, true)).filter(Boolean);
    if (errs.length) return { reply: errs[0]!, operations: [] };
    if (pending.length - refs.length < 1) return { reply: "すべての工程がなくなってしまうので、削除できません。", operations: [] };
    return {
      reply: `${refs.map((r) => label(steps, r)).join("、")}を削除します。${DRAFT_NOTE}`,
      operations: refs.map((r) => ({ type: "remove" as const, step_id: r.id })),
    };
  }

  /* ---------- 追加 ---------- */
  if (/(追加|足して|入れて|加えて|増やして|挟んで)/.test(text)) {
    const quoted = text.match(/[「『"](.+?)[」』"]/)?.[1];
    let title =
      quoted ??
      text
        // 位置の指定（「3番目の後に」「最初に」など）を先に取り除き、動詞以降を落とす
        .replace(/(\d+\s*(?:番目|つ目)|最初|最後|先頭|今の工程|この工程)の?(?:後|あと|前)?に/g, "")
        .replace(/(を|も)?\s*(追加|足して|入れて|加えて|増やして|挟んで).*$/, "")
        .replace(/(という|って)?(工程|ステップ)$/, "")
        .replace(/[をも、。\s]+$/, "")
        .trim();
    if (!title || title.length < 2) return { reply: "どんな工程を追加しますか？「『参考書を買う』を追加して」のように教えてください。", operations: [] };
    if (title.length > 30) title = title.slice(0, 30);

    let after: string | null = steps[steps.length - 1]?.id ?? null;
    let where = "最後";
    const posRef = text.match(/(\d+)\s*(?:番目|つ目)の?(前|後|あと)/);
    if (/(最初|先頭)に/.test(text)) {
      const lastStarted = [...steps].reverse().find((s) => s.status !== "pending");
      after = lastStarted?.id ?? null;
      where = lastStarted ? "これからやる工程の最初" : "先頭";
    } else if (posRef) {
      const n = Number(posRef[1]);
      const base = steps[n - 1];
      if (!base) return { reply: `${n}番目の工程は見つかりませんでした（全部で${steps.length}工程です）。`, operations: [] };
      after = posRef[2] === "前" ? steps[n - 2]?.id ?? null : base.id;
      where = `${n}番目の${posRef[2] === "前" ? "前" : "後"}`;
      if (posRef[2] === "前" && steps[n - 2]?.status === "done" && base.status === "done") return { reply: "完了済みの工程の間には追加できません。", operations: [] };
    } else if (/(今の工程|この工程|次に)/.test(text) || req.context === "focus") {
      if (current) {
        after = current.id;
        where = "今の工程の後";
      }
    }
    const work_type: WorkType = /(PC|パソコン|検索|調べ)/i.test(title) ? "pc" : OFFLINE_HINT.test(title) ? "offline" : "pc";
    return {
      reply: `「${title}」を${where}に追加します。${work_type === "offline" ? "PCから離れてやる作業として登録しますね。" : ""}${DRAFT_NOTE}`,
      operations: [
        {
          type: "add",
          temp_id: tempId(),
          after_step_id: after,
          step: { title, description: `${title}。`, work_type, reference_urls: [], estimated_minutes: 20 },
        },
      ],
    };
  }

  /* ---------- 作業種別・時間・名前の修正 ---------- */
  const refs = findRefs(ctx);
  const ref = refs[0] ?? (req.context === "focus" && /(今|この|これ)/.test(text) ? current : undefined);
  if (ref) {
    const err = checkEditable(ctx, ref);
    if (err) return { reply: err, operations: [] };
    if (/(オフライン|PCから離れ|紙で|手書きで)/.test(text)) {
      return { reply: `${label(steps, ref)}をオフライン作業に変更します。${DRAFT_NOTE}`, operations: [{ type: "update", step_id: ref.id, patch: { work_type: "offline" } }] };
    }
    if (/(PC作業|パソコン作業|PCで)/i.test(text)) {
      return { reply: `${label(steps, ref)}をPC作業に変更します。${DRAFT_NOTE}`, operations: [{ type: "update", step_id: ref.id, patch: { work_type: "pc" } }] };
    }
    const time = text.match(/(\d+)\s*(分|時間)/);
    if (time && !/番目/.test(time[0])) {
      const min = Number(time[1]) * (time[2] === "時間" ? 60 : 1);
      return { reply: `${label(steps, ref)}の目安時間を${min}分にします。${DRAFT_NOTE}`, operations: [{ type: "update", step_id: ref.id, patch: { estimated_minutes: min } }] };
    }
    const rename = text.match(/[「『"](.+?)[」』"]\s*に/) ?? text.match(/(?:を|は)\s*(.+?)\s*に(?:変更|変えて|して|修正|直して)/);
    if (rename && /(変更|変えて|して|修正|直して|名前)/.test(text)) {
      const newTitle = rename[1].replace(/^.*?(番目|工程)(を|は)?/, "").trim();
      if (newTitle && newTitle !== ref.title) {
        return { reply: `${label(steps, ref)}を「${newTitle}」に変更します。${DRAFT_NOTE}`, operations: [{ type: "update", step_id: ref.id, patch: { title: newTitle } }] };
      }
    }
  }

  /* ---------- 相談（変更なし） ---------- */
  if (req.context === "focus" && current) {
    return {
      reply: `「${current.title}」についてですね。\nコツは、完璧を目指さず“まず形にする”こと。目安は${current.estimated_minutes ?? 25}分なので、タイマーをかけて区切ってみてください。\n\n詰まっているなら「詰まった」、気が重いなら「やる気が出ない」と送ってもらえれば、工程を小さく調整する案を出します。`,
      operations: [],
    };
  }
  return {
    reply:
      "計画の調整ならお任せください。たとえば次のように話しかけてください。\n・「3番目を削除して」\n・「『参考書を買う』を最初に追加して」\n・「2番目をもっと細かく分けて」\n・「1番目と2番目を入れ替えて」\n・「4番目をオフライン作業に」「5番目を30分に」",
    operations: [],
  };
}

export async function mockChat(req: ChatRequest): Promise<ChatResult> {
  await new Promise((r) => setTimeout(r, 700 + Math.random() * 500));
  const steps = [...req.steps].sort((a, b) => a.order_index - b.order_index);
  return handle({ req, steps, text: normalize(req.message), current: steps.find((s) => s.id === req.current_step_id) });
}
