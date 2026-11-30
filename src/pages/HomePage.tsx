import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, CornerDownLeft, Play, ShieldAlert, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { StepSkeleton } from "@/components/plan/StepCard";
import { LocalImportBanner } from "@/components/layout/LocalImportBanner";
import { ToolSetupBanner } from "@/components/tools/ToolSetupBanner";
import { AIError, ai } from "@/lib/ai";
import { sanitizeGeneratedSteps } from "@/lib/env-suggest";
import { isCloud, repository } from "@/lib/repository";
import { notifyProjectChanged, useProjectSync, useRefreshOnFocus } from "@/lib/sync";
import { STATUS_LABEL } from "@/lib/format";
import type { ProjectWithSteps } from "@/types/domain";
import { cn } from "@/lib/utils";

const EXAMPLES = ["ポートフォリオサイトを作って公開したい", "3ヶ月でTOEIC 700点を取りたい", "技術ブログを1本書きたい", "引っ越しの準備を進めたい"];

const LOADING_MESSAGES = ["目標を読み解いています…", "すぐ着手できる大きさに分解しています…", "参考になるページを探しています…", "下書きを整えています…"];

export default function HomePage() {
  const navigate = useNavigate();
  const [goal, setGoal] = useState("");
  const [generating, setGenerating] = useState(false);
  const [msgIndex, setMsgIndex] = useState(0);
  const [active, setActive] = useState<ProjectWithSteps[]>([]);

  // 進行中のプロジェクト（最大3件）を「続きから再開」に表示
  const loadActive = () =>
    repository
      .listProjects()
      .then((list) => setActive(list.filter((p) => p.status !== "completed" && p.status !== "archived").slice(0, 3)))
      .catch(() => undefined);

  useEffect(() => {
    loadActive();
  }, []);
  useRefreshOnFocus(loadActive);
  useProjectSync(() => loadActive());

  useEffect(() => {
    if (!generating) return;
    const t = setInterval(() => setMsgIndex((i) => Math.min(i + 1, LOADING_MESSAGES.length - 1)), 2500);
    return () => clearInterval(t);
  }, [generating]);

  const submit = async () => {
    const text = goal.trim();
    if (!text || generating) return;
    setGenerating(true);
    setMsgIndex(0);
    try {
      // 登録済みツールも渡し、工程ごとの作業環境（＋新しいツールの提案）も一緒に作る
      const tools = await repository.listTools().catch(() => []);
      const result = await ai.generateBreakdown({ goal: text, revision: 1, tools: tools.map(({ id, name, kind, url }) => ({ id, name, kind, url })) });
      const project = await repository.createDraftProject(text, result.title, sanitizeGeneratedSteps(result.steps, tools));
      notifyProjectChanged(project.id);
      navigate(`/projects/${project.id}/plan`);
    } catch (e) {
      toast.error(e instanceof AIError ? e.message : "工程の生成に失敗しました。時間をおいてもう一度お試しください。");
      setGenerating(false);
    }
  };

  return (
    <div className="relative overflow-hidden">
      <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />

      <div className="relative mx-auto max-w-2xl px-4 pb-10 pt-8 sm:px-6 sm:pt-16">
        {!generating && <LocalImportBanner onImported={loadActive} />}
        {!generating && <ToolSetupBanner />}
        {!generating && active.length > 0 && (
          <div className="mb-8 space-y-2 sm:mb-12">
            {active.map((p, i) => (
              <ResumeCard key={p.id} project={p} primary={i === 0} />
            ))}
            {active.length >= 3 && (
              <Link to="/projects" className="block pt-1 text-center text-xs font-semibold text-muted-foreground hover:text-primary">
                すべてのプロジェクトを見る →
              </Link>
            )}
          </div>
        )}

        {generating ? (
          <div className="animate-rise-in">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent">
                <Sparkles className="h-6 w-6 animate-pulse text-primary" />
              </div>
              <p className="text-sm font-semibold text-primary">{LOADING_MESSAGES[msgIndex]}</p>
              <p className="mt-2 line-clamp-2 text-lg font-bold">「{goal}」</p>
            </div>
            <StepSkeleton />
          </div>
        ) : (
          <>
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground shadow-sm">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                目標達成コパイロット
              </span>
              <h1 className="mt-5 text-[28px] font-black leading-tight sm:text-5xl">
                その目標、
                <br className="sm:hidden" />
                <span className="bg-gradient-to-r from-primary to-[hsl(270_70%_60%)] bg-clip-text text-transparent">最初の一歩</span>まで
                <br />
                分解します。
              </h1>
              <p className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
                漠然とした目標を入れるだけ。AIがすぐ着手できる工程に分けて、
                <br className="hidden sm:block" />
                今やるべき<strong className="text-foreground">1つだけ</strong>を表示します。
              </p>
            </div>

            <form
              className="mt-8"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <div className="rounded-2xl border bg-card p-2 shadow-lg shadow-primary/5 focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10">
                <Textarea
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
                  }}
                  maxLength={200}
                  rows={3}
                  placeholder="例：ポートフォリオサイトを作って公開したい"
                  className="min-h-[96px] resize-none border-0 bg-transparent text-base shadow-none focus-visible:ring-0"
                  aria-label="目標"
                />
                <div className="flex items-center justify-between gap-2 px-2 pb-1">
                  <span className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex">
                    <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px]">Ctrl</kbd>+
                    <kbd className="rounded border bg-muted px-1.5 font-mono text-[10px]">
                      <CornerDownLeft className="inline h-2.5 w-2.5" />
                    </kbd>
                    で送信
                  </span>
                  <Button type="submit" disabled={!goal.trim()} className="ml-auto">
                    工程に分解する
                    <ArrowRight />
                  </Button>
                </div>
              </div>
            </form>

            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setGoal(ex)}
                  className="rounded-full border bg-card/80 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                >
                  {ex}
                </button>
              ))}
            </div>

            <p className="mx-auto mt-8 flex max-w-md items-start gap-2 rounded-xl bg-muted/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                工程の生成・調整のため、入力した目標とAIへのメッセージ、工程の内容のみをAIサービスへ送信します。
                <strong className="text-foreground">個人情報や機密情報は入力しないでください。</strong>
                {isCloud ? "計画と進捗はあなただけがアクセスできる状態でクラウドに保存されます。" : "計画と進捗はこのブラウザ内にだけ保存されます。"}
              </span>
            </p>

            <HowItWorks />
          </>
        )}
      </div>
    </div>
  );
}

function ResumeCard({ project, primary }: { project: ProjectWithSteps; primary: boolean }) {
  const done = project.steps.filter((s) => s.status === "done").length;
  const total = project.steps.length;
  const current = project.steps.find((s) => s.id === project.current_step_id);
  const to = project.status === "active" ? `/projects/${project.id}/focus` : `/projects/${project.id}/plan`;

  return (
    <Link
      to={to}
      className={cn(
        "group block animate-rise-in rounded-2xl border bg-card p-4 shadow-sm transition-all hover:border-primary hover:shadow-md",
        primary ? "border-primary/30" : "py-3"
      )}
    >
      <div className="flex items-center gap-3">
        <div className={cn("flex shrink-0 items-center justify-center rounded-xl", primary ? "h-10 w-10 bg-primary text-primary-foreground" : "h-8 w-8 bg-secondary text-muted-foreground")}>
          <Play className="h-4 w-4 fill-current" />
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("text-xs font-semibold", primary ? "text-primary" : "text-muted-foreground")}>
            {primary ? "続きから再開 ・ " : ""}
            {STATUS_LABEL[project.status]}
          </p>
          <p className="truncate font-bold">{project.title}</p>
          {current && primary && <p className="truncate text-xs text-muted-foreground">いまの工程：{current.title}</p>}
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
      </div>
      {project.status === "active" && primary && (
        <div className="mt-3 flex items-center gap-3">
          <Progress value={(done / total) * 100} className="h-1.5" />
          <span className="shrink-0 font-mono text-xs text-muted-foreground">
            {done}/{total}
          </span>
        </div>
      )}
    </Link>
  );
}

function HowItWorks() {
  const items = [
    { n: "01", t: "目標を入力", d: "やりたいことをそのまま一言で。" },
    { n: "02", t: "下書きを確認して確定", d: "AIの提案は半透明の下書き。納得したら確定。" },
    { n: "03", t: "今の1つだけに集中", d: "完了するたびに次の工程が現れます。" },
  ];
  return (
    <div className="mt-14 grid gap-3 sm:grid-cols-3">
      {items.map((i) => (
        <div key={i.n} className="rounded-xl border bg-card/70 p-4">
          <span className="font-mono text-xs font-bold text-primary">{i.n}</span>
          <p className="mt-1 font-bold">{i.t}</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{i.d}</p>
        </div>
      ))}
    </div>
  );
}
