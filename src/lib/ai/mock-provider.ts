/**
 * モックAI：キーワードからカテゴリを推定し、テンプレートで3〜8工程を作る。
 * UI確認用。本物のLLMに差し替えても同じ BreakdownResult 形式を返せばよい。
 */
import type { GeneratedStep, SuggestedTool } from "@/types/domain";
import type { AIProvider, BreakdownRequest, BreakdownResult, EnvironmentRequest, EnvironmentResult } from "./types";
import { mockChat } from "./mock-chat";

type Tpl = Omit<GeneratedStep, "reference_urls"> & { urls?: [string, string][] };

const g = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

interface Category {
  keywords: RegExp;
  build: (goal: string) => Tpl[];
}

const CATEGORIES: Category[] = [
  {
    keywords: /(アプリ|開発|プログラ|web|サイト|ポートフォリオ|react|コード|実装|ツール)/i,
    build: (goal) => [
      { title: "作りたいものを3行で書き出す", description: "誰の・どんな困りごとを・どう解決するかを3行でメモする。完璧でなくてOK。", work_type: "offline", estimated_minutes: 15 },
      { title: "AIに必要な画面と機能を相談する", description: "Claude などの汎用AIに3行メモを渡し、必要な画面と機能の一覧・作る順番を出してもらう。", work_type: "pc", estimated_minutes: 15, urls: [["Claude（汎用AI）", "https://claude.ai"]] },
      { title: "似たサービスを3つ調べる", description: "既存サービスの画面と機能を眺めて、真似したい点・違いを出したい点をメモする。", work_type: "pc", estimated_minutes: 30, urls: [["類似サービスを検索", g(`${goal} 類似サービス`)], ["Product Hunt", "https://www.producthunt.com/"]] },
      { title: "画面のラフを手書きする", description: "紙に主要な画面を2〜3枚描く。ボタンの位置くらいの粗さで十分。", work_type: "offline", estimated_minutes: 20 },
      { title: "開発環境をセットアップする", description: "プロジェクトを作成し、ローカルで起動できる状態にする。", work_type: "pc", estimated_minutes: 30, urls: [["Vite 公式ガイド", "https://ja.vite.dev/guide/"], ["React 公式ドキュメント", "https://ja.react.dev/learn"]] },
      { title: "一番大事な1画面を作る", description: "コア機能の画面だけを、見た目は気にせず動くところまで作る。", work_type: "pc", estimated_minutes: 90, urls: [["MDN Web Docs", "https://developer.mozilla.org/ja/"]] },
      { title: "自分で触って気になる点を3つ直す", description: "実際に使ってみて、引っかかったところを優先度順に3つだけ直す。", work_type: "pc", estimated_minutes: 45 },
      { title: "公開して誰か1人に見せる", description: "デプロイしてURLを友人やSNSで共有し、感想をもらう。", work_type: "pc", estimated_minutes: 30, urls: [["Netlify", "https://www.netlify.com/"], ["Vercel", "https://vercel.com/"]] },
    ],
  },
  {
    keywords: /(勉強|学習|資格|試験|英語|toeic|英検|検定|覚え|学ぶ|マスター)/i,
    build: (goal) => [
      { title: "試験日・ゴールの水準を決める", description: "いつまでに・どのレベルを目指すかを1行で決めて紙に書く。", work_type: "offline", estimated_minutes: 10 },
      { title: "出題範囲と合格ラインを調べる", description: "公式サイトで範囲・形式・配点を確認する。", work_type: "pc", estimated_minutes: 20, urls: [["公式情報を検索", g(`${goal} 公式 出題範囲`)]] },
      { title: "定番の教材を1冊だけ選ぶ", description: "レビューを比較して、メイン教材を1冊に絞る。迷ったら一番売れているもの。", work_type: "pc", estimated_minutes: 20, urls: [["おすすめ教材を検索", g(`${goal} おすすめ 参考書`)]] },
      { title: "過去問・模試を1回分解いてみる", description: "今の実力を知るため、時間を測って1回分だけ解く。点数は気にしない。", work_type: "offline", estimated_minutes: 60 },
      { title: "苦手分野を3つ書き出す", description: "解き直しながら、落とした問題の傾向を3つにまとめる。", work_type: "offline", estimated_minutes: 20 },
      { title: "AIに苦手分野の練習問題を作ってもらう", description: "汎用AIに苦手分野を伝え、解説つきの練習問題を10問作ってもらう。", work_type: "pc", estimated_minutes: 15, urls: [["Claude（汎用AI）", "https://claude.ai"]] },
      { title: "1週間分の学習スケジュールを作る", description: "1日の学習時間と内容をカレンダーに入れる。最初は少なめに。", work_type: "pc", estimated_minutes: 20, urls: [["Google カレンダー", "https://calendar.google.com/"]] },
      { title: "初日の学習（25分）をやってみる", description: "苦手分野の1つ目から、タイマーで25分だけ取り組む。", work_type: "offline", estimated_minutes: 25 },
    ],
  },
  {
    keywords: /(ブログ|記事|執筆|書く|note|レポート|論文|原稿|小説|ライティング)/i,
    build: (goal) => [
      { title: "伝えたいことを1文にする", description: "読んだ人にどうなってほしいかを1文で書く。これが記事の軸になる。", work_type: "offline", estimated_minutes: 10 },
      { title: "AIに構成案を3パターン出してもらう", description: "汎用AIに伝えたいことを渡し、見出し構成を3パターン出してもらって、良いところを組み合わせる。", work_type: "pc", estimated_minutes: 15, urls: [["Claude（汎用AI）", "https://claude.ai"]] },
      { title: "関連する記事・資料を集める", description: "参考になる記事を3〜5本開いて、使えそうな情報をメモする。", work_type: "pc", estimated_minutes: 30, urls: [["関連情報を検索", g(goal)], ["Google Scholar", "https://scholar.google.co.jp/"]] },
      { title: "見出し（構成）を箇条書きする", description: "導入・本論（3つ程度）・まとめの見出しだけを先に決める。", work_type: "offline", estimated_minutes: 20 },
      { title: "本文を一気に書き切る", description: "推敲は後回し。誤字も気にせず最後まで書き切る。", work_type: "pc", estimated_minutes: 60 },
      { title: "声に出して読み、直す", description: "音読して引っかかった箇所を直す。一晩置けるならなお良し。", work_type: "pc", estimated_minutes: 30 },
      { title: "公開・提出する", description: "タイトルと画像を整えて公開（提出）する。", work_type: "pc", estimated_minutes: 15, urls: [["note", "https://note.com/"]] },
    ],
  },
  {
    keywords: /(デザイン|動画|イラスト|絵|写真|撮影|編集|ロゴ|作曲|音楽|制作)/i,
    build: (goal) => [
      { title: "参考作品を10個集める", description: "好きな雰囲気の作品を集めて、ムードボードを作る。", work_type: "pc", estimated_minutes: 30, urls: [["Pinterest", "https://www.pinterest.jp/"], ["参考作品を検索", g(`${goal} 参考 作品`)]] },
      { title: "コンセプトを3つのキーワードにする", description: "集めた参考から共通点を言葉にする（例：やわらかい・余白・青）。", work_type: "offline", estimated_minutes: 15 },
      { title: "ラフを3案描く", description: "紙やメモに、時間をかけずに方向性の違う3案を描く。", work_type: "offline", estimated_minutes: 30 },
      { title: "1案を選んで制作に入る", description: "ツールを開き、選んだ案の骨組みを作る。", work_type: "pc", estimated_minutes: 90, urls: [["Figma", "https://www.figma.com/"], ["Canva", "https://www.canva.com/ja_jp/"]] },
      { title: "全体を見直して仕上げる", description: "時間を置いて見直し、気になる点を直して書き出す。", work_type: "pc", estimated_minutes: 45 },
    ],
  },
  {
    keywords: /(引っ越|引越|旅行|イベント|準備|計画|片付け|掃除|整理)/i,
    build: (goal) => [
      { title: "やることを紙に全部書き出す", description: "思いつくことを順不同でとにかく書き出す。", work_type: "offline", estimated_minutes: 15 },
      { title: "期限と予算を決める", description: "いつまでに、いくらまでで終えるかを決める。", work_type: "offline", estimated_minutes: 10 },
      { title: "必要な手続き・情報を調べる", description: "申し込みや予約が必要なものを調べて、締め切りをメモする。", work_type: "pc", estimated_minutes: 30, urls: [["やることリストを検索", g(`${goal} やること リスト`)]] },
      { title: "予約・申し込みを済ませる", description: "締め切りが近いものから順に、予約や申し込みを完了する。", work_type: "pc", estimated_minutes: 30 },
      { title: "当日までの準備を進める", description: "書き出したリストを上から順に片付ける。", work_type: "offline", estimated_minutes: 60 },
    ],
  },
];

const FALLBACK = (goal: string): Tpl[] => [
  { title: "ゴールの状態を1文で書く", description: `「${goal}」が達成できたら、何がどうなっているかを1文で書く。`, work_type: "offline", estimated_minutes: 10 },
  { title: "AIに進め方の全体像を聞く", description: `汎用AIに「${goal}」を伝え、進め方と注意点を箇条書きで出してもらう。`, work_type: "pc", estimated_minutes: 10, urls: [["Claude（汎用AI）", "https://claude.ai"]] },
  { title: "必要な情報をざっと調べる", description: "やり方や事例を検索し、参考になりそうなページを3つ見つける。", work_type: "pc", estimated_minutes: 30, urls: [["やり方を検索", g(`${goal} やり方`)], ["事例を検索", g(`${goal} 事例`)]] },
  { title: "やることを小さく分けて書き出す", description: "調べた内容をもとに、30分以内で終わるサイズに分けて書き出す。", work_type: "offline", estimated_minutes: 20 },
  { title: "最初の1つに25分だけ取り組む", description: "書き出したうち一番簡単なものから、タイマーで25分だけ着手する。", work_type: "pc", estimated_minutes: 25 },
  { title: "振り返って次の一歩を決める", description: "やってみて分かったことをメモし、次にやることを1つ決める。", work_type: "offline", estimated_minutes: 10 },
];

/** 作り直しのたびに少し違う案にする */
function vary(tpls: Tpl[], revision: number, hint?: string): Tpl[] {
  let list = [...tpls];
  const wantsDetail = hint && /(細か|詳し|丁寧|多く)/.test(hint);
  const wantsShort = hint && /(少な|短|ざっくり|シンプル|簡単)/.test(hint);
  if (wantsShort) list = list.filter((_, i) => i % 2 === 0 || i === list.length - 1);
  else if (!wantsDetail && revision > 1) {
    // 偶数回目は1工程減らす
    if (revision % 2 === 0 && list.length > 4) list.splice(Math.floor(list.length / 2), 1);
  }
  if (wantsDetail && list.length < 8) {
    list.splice(1, 0, { title: "使う道具・環境をそろえる", description: "作業に必要なアプリ・資料・道具を先に手元にそろえておく。", work_type: "pc", estimated_minutes: 15 });
  }
  return list.slice(0, 8);
}

function makeTitle(goal: string) {
  const t = goal.replace(/[。．.!！?？\n]/g, " ").trim();
  return t.length > 24 ? t.slice(0, 24) + "…" : t;
}

export const mockProvider: AIProvider = {
  async generateBreakdown({ goal, hint, revision, tools = [] }: BreakdownRequest): Promise<BreakdownResult> {
    await new Promise((r) => setTimeout(r, 1400 + Math.random() * 600));
    const cat = CATEGORIES.find((c) => c.keywords.test(goal));
    const tpls = vary(cat ? cat.build(goal) : FALLBACK(goal), revision, hint);
    return {
      title: makeTitle(goal),
      steps: tpls.map(({ urls, ...rest }) => {
        const step = { ...rest, reference_urls: (urls ?? []).map(([title, url]) => ({ title, url })) };
        return { ...step, environment: envForStep(step, tools) };
      }),
    };
  },
  chat: mockChat,
  suggestEnvironment: async (req) => mockEnvironment(req),
};

type ToolLite = EnvironmentRequest["tools"][number];
type StepLite = { title: string; description: string; work_type: "pc" | "offline"; reference_urls: { title: string; url: string }[] };

const AI_TOOL = /(claude|chatgpt|gemini|copilot|perplexity)/i;
const HINTS: { step: RegExp; tool: RegExp; suggest: SuggestedTool }[] = [
  {
    step: /(AI|汎用AI|下書き|たたき台|要約|構成|アイデア|ブレスト|問題を作|相談)/,
    tool: AI_TOOL,
    suggest: { name: "Claude", kind: "site", url: "https://claude.ai", reason: "たたき台づくり・要約・アイデア出しを AI に任せると、考える時間を大きく減らせます" },
  },
  {
    step: /(コード|開発|実装|セットアップ|画面を作|直す)/,
    tool: /(code|vs ?code|visual studio|cursor|intellij|webstorm)/i,
    suggest: { name: "Visual Studio Code", kind: "app", url: null, reason: "無料で使えて拡張機能が豊富な定番のコードエディタです" },
  },
  {
    step: /(デザイン|ラフ|ムードボード|画面)/,
    tool: /(figma|canva|photoshop|illustrator)/i,
    suggest: { name: "Figma", kind: "site", url: "https://www.figma.com", reason: "ブラウザで画面のラフやデザインを作れ、共有も簡単です" },
  },
  {
    step: /(書|記事|ブログ|本文|メモ|まとめ)/,
    tool: /(word|notion|docs|ドキュメント|obsidian|note|メモ)/i,
    suggest: { name: "Google ドキュメント", kind: "site", url: "https://docs.google.com", reason: "どの端末からでも書けて、自動保存されます" },
  },
];

/**
 * モック：1つの工程の作業環境
 * - 登録済みツールを優先（工程の文章にツール名が出てくる・用途が合う）
 * - 合うツールが登録されていなければ、新しいツールとして提案（登録するまでは開かない）
 * - オフライン作業は何も開かない
 */
function envForStep(s: StepLite, tools: ToolLite[]) {
  if (s.work_type === "offline") return { tool_ids: [], urls: [], layout: "none" as const, browser_mode: null, suggested_tools: [] };
  const text = `${s.title} ${s.description}`;
  const picked: ToolLite[] = [];
  const suggested: SuggestedTool[] = [];
  for (const t of tools) if (text.toLowerCase().includes(t.name.toLowerCase())) picked.push(t);
  for (const h of HINTS) {
    if (!h.step.test(text)) continue;
    const registered = tools.filter((t) => h.tool.test(t.name));
    if (registered.length) picked.push(registered[0]);
    else suggested.push(h.suggest);
  }
  const toolIds = [...new Set(picked.map((t) => t.id))].slice(0, 2);
  // AI の工程で AI ツールを登録済みなら、参考URL（claude.ai）は重ねて開かない
  const urls = s.reference_urls.filter((r) => !(AI_TOOL.test(r.url) && picked.some((t) => AI_TOOL.test(t.name)))).slice(0, 1).map((r) => r.url);
  const count = toolIds.length + urls.length;
  return {
    tool_ids: toolIds,
    urls,
    layout: count >= 2 ? ("split" as const) : count === 1 ? ("focus" as const) : ("none" as const),
    browser_mode: null,
    suggested_tools: suggested.slice(0, 2),
  };
}

/** モック：作業環境の提案（「作業環境をAIで提案」ボタン） */
function mockEnvironment({ steps, tools }: EnvironmentRequest): EnvironmentResult {
  return {
    environments: steps.map((s) => {
      const e = envForStep(s, tools);
      return { step_id: s.id, tool_ids: e.tool_ids, urls: e.urls, layout: e.layout, suggested_tools: e.suggested_tools };
    }),
  };
}
