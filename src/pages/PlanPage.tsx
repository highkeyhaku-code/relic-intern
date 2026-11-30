import { useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, Clock, Coffee, Loader2, MessageSquareText, Monitor, Play, RefreshCw, Sparkles, Undo2, Wand2, Wrench, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StepCard, StepSkeleton } from "@/components/plan/StepCard";
import { PageLoader } from "@/components/layout/PageLoader";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { useChat } from "@/hooks/useChat";
import { previewOperations } from "@/lib/plan-ops";
import { EnvironmentChips } from "@/components/env/EnvironmentChips";
import { EnvironmentDialog } from "@/components/env/EnvironmentDialog";
import { useTools } from "@/hooks/useTools";
import { desktop } from "@/lib/desktop";
import { normalizeEnv } from "@/lib/environment";
import { sanitizeGeneratedSteps, suggestEnvironments } from "@/lib/env-suggest";
import type { Step, StepEnvironment, SuggestedTool } from "@/types/domain";
import { useProject } from "@/hooks/useProject";
import { AIError, ai } from "@/lib/ai";
import { repository } from "@/lib/repository";
import { STATUS_LABEL, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";

const HINTS = ["もっと細かく", "もっとざっくり", "初心者向けに"];

export default function PlanPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { project, setProject, loading, busy, run } = useProject(id);
  const chat = useChat(project, setProject, "plan");
  const [chatOpen, setChatOpen] = useState(false);
  const { tools, bindings, reload: reloadTools } = useTools();
  const [envStep, setEnvStep] = useState<Step | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [hint, setHint] = useState("");
  const [regenerating, setRegenerating] = useState(false);

  // AIの変更案があれば、反映前の「下書きプレビュー」を表示
  const displaySteps = useMemo(() => {
    if (!project) return [];
    return chat.pending?.operations ? previewOperations(project.steps, chat.pending.operations, project.id) : project.steps;
  }, [project, chat.pending]);
  const proposal = chat.pending;

  if (loading) return <PageLoader />;
  if (!project) return <Navigate to="/projects" replace />;

  const isDraft = project.status === "drafting";
  const isReady = project.status === "ready";
  const totalMin = project.steps.reduce((a, s) => a + (s.estimated_minutes ?? 0), 0);
  const pcCount = project.steps.filter((s) => s.work_type === "pc").length;
  const offCount = project.steps.length - pcCount;

  const confirm = async () => {
    // 確定直後はバナーの「元に戻す」で下書きに戻せる（工程開始まで）
    await run(() => repository.confirmDraft(project.id));
  };

  const revert = async () => {
    if (await run(() => repository.revertToDraft(project.id))) toast("下書きに戻しました");
  };

  const regenerate = async () => {
    setRegenOpen(false);
    // 作り直すと工程IDが変わるので、未反映の変更案は破棄しておく
    if (chat.pending) await chat.discard(chat.pending.id);
    setRegenerating(true);
    try {
      const result = await ai.generateBreakdown({
        goal: project.goal,
        hint: hint.trim() || undefined,
        revision: project.draft_revision + 1,
        previous_titles: project.steps.map((s) => s.title),
        tools: tools.map(({ id, name, kind, url }) => ({ id, name, kind, url })),
      });
      if (await run(() => repository.replaceDraftSteps(project.id, sanitizeGeneratedSteps(result.steps, tools)))) setHint("");
    } catch (e) {
      toast.error(e instanceof AIError ? e.message : "作り直しに失敗しました");
    } finally {
      setRegenerating(false);
    }
  };

  const start = async () => {
    // 確定トーストの「元に戻す」は開始後は無効なので閉じる
    toast.dismiss();
    // デスクトップ版：最初の工程の作業環境を事前確認してから開く
    if (await run(() => repository.startNextStep(project.id))) navigate(`/projects/${project.id}/focus${desktop ? "?preflight=1" : ""}`);
  };

  const saveEnvironment = async (stepId: string, env: StepEnvironment) => {
    await run(() => repository.setStepEnvironments(project.id, { [stepId]: env }));
  };

  /**
   * 新しいツールの提案を「登録して使う」
   * サイトはそのまま登録、アプリはデスクトップ版でこのPCの場所を選んで登録。
   * 同じツールを提案されている工程すべてに追加する
   */
  const adoptSuggestion = async (sg: SuggestedTool) => {
    try {
      let toolId: string;
      if (sg.kind === "site") {
        toolId = (await repository.createTool({ kind: "site", name: sg.name, url: sg.url })).id;
      } else {
        if (!desktop) {
          toast("アプリの登録はデスクトップ版で行えます", { description: "Web 版ではサイトだけ登録できます" });
          return;
        }
        const picked = await desktop.tools.pick("app");
        if (!picked) return;
        const tool = await repository.createTool({ kind: "app", name: sg.name });
        await desktop.tools.setBinding(tool.id, { path: picked.path, process_name: picked.process_name });
        toolId = tool.id;
      }
      const envs: Record<string, StepEnvironment> = {};
      for (const st of project.steps) {
        const env = normalizeEnv(st.environment);
        if (!(env.suggested_tools ?? []).some((x) => x.name === sg.name)) continue;
        const app_ids = env.app_ids.includes(toolId) ? env.app_ids : [...env.app_ids, toolId];
        const count = app_ids.length + env.open_urls.length;
        envs[st.id] = {
          ...env,
          app_ids,
          // 提案の参考URL（AI サイトなど）と同じページは、ツールとして開くので重ねない
          open_urls: sg.url ? env.open_urls.filter((u) => !u.startsWith(sg.url!)) : env.open_urls,
          window_layout: env.window_layout ?? (count >= 2 ? "split" : "focus"),
          suggested_tools: (env.suggested_tools ?? []).filter((x) => x.name !== sg.name),
        };
      }
      await run(() => repository.setStepEnvironments(project.id, envs));
      await reloadTools();
      toast.success(`「${sg.name}」を登録し、${Object.keys(envs).length}個の工程の作業環境に追加しました`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "登録に失敗しました");
    }
  };

  const dismissSuggestion = async (step: Step, sg: SuggestedTool) => {
    const env = normalizeEnv(step.environment);
    await run(() => repository.setStepEnvironments(project.id, { [step.id]: { ...env, suggested_tools: (env.suggested_tools ?? []).filter((x) => x.name !== sg.name) } }));
  };

  /** AI に作業環境を提案してもらう（登録済みツールと参考URLの範囲だけ）。直後なら元に戻せる */
  const suggest = async () => {
    setSuggesting(true);
    try {
      const before = Object.fromEntries(project.steps.map((s) => [s.id, normalizeEnv(s.environment)]));
      const envs = await suggestEnvironments(project, tools);
      const updated = await run(() => repository.setStepEnvironments(project.id, envs));
      if (updated) {
        const count = Object.values(envs).filter((e) => e.app_ids.length + e.open_urls.length > 0).length;
        toast.success(`${count}個の工程に作業環境を設定しました`, {
          action: { label: "元に戻す", onClick: () => run(() => repository.setStepEnvironments(project.id, before)) },
        });
      }
    } catch (e) {
      toast.error(e instanceof AIError ? e.message : "作業環境の提案に失敗しました");
    } finally {
      setSuggesting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 sm:pt-10 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-8">
      <div className="min-w-0">
      <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> 戻る
      </Link>

      {/* ヘッダー */}
      <div className="mt-4">
        <div className="flex items-center gap-2">
          {isDraft ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-primary/50 bg-accent px-2 py-0.5 text-xs font-bold text-primary">
              <Sparkles className="h-3 w-3" /> AIの下書き
              {project.draft_revision > 1 && <span className="font-mono">（{project.draft_revision}案目）</span>}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-xs font-bold text-secondary-foreground">
              {STATUS_LABEL[project.status]}
            </span>
          )}
        </div>
        <h1 className="mt-2 text-2xl font-black leading-snug sm:text-3xl">{project.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">目標：{project.goal}</p>

        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs font-medium text-muted-foreground">
          <span>{project.steps.length}工程</span>
          {totalMin > 0 && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              合計{formatMinutes(totalMin)}
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Monitor className="h-3.5 w-3.5 text-pc" />
            PC作業 {pcCount}
          </span>
          <span className="inline-flex items-center gap-1">
            <Coffee className="h-3.5 w-3.5 text-offline" />
            オフライン {offCount}
          </span>
        </div>
      </div>

      {isDraft && (
        <p className="mt-5 rounded-xl border border-dashed border-primary/40 bg-accent/60 px-4 py-3 text-sm leading-relaxed text-accent-foreground">
          これはAIの<strong>提案（下書き）</strong>です。内容を確認して、よければ確定してください。
          気に入らなければ何度でも作り直せます。
        </p>
      )}

      {isReady && (
        <div className="mt-5 flex animate-rise-in items-center gap-3 rounded-xl border border-success/30 bg-success/10 px-4 py-3">
          <Check className="h-5 w-5 shrink-0 text-success" strokeWidth={3} />
          <p className="flex-1 text-sm font-semibold">計画を確定しました。準備ができたら最初の工程を始めましょう。</p>
          <Button variant="ghost" size="sm" onClick={revert} disabled={busy}>
            <Undo2 /> 元に戻す
          </Button>
        </div>
      )}

      {proposal && (
        <div className="mt-5 flex animate-rise-in items-center gap-3 rounded-xl border-2 border-dashed border-primary/50 bg-accent/70 px-4 py-3">
          <MessageSquareText className="h-5 w-5 shrink-0 text-primary" />
          <p className="flex-1 text-sm font-semibold text-accent-foreground">AIの変更案を下書き表示しています。「反映する」まで計画は変わりません。</p>
        </div>
      )}

      {/* フェーズ4：作業環境（工程ごとに開くもの） */}
      {project.status !== "completed" && !proposal && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {tools.length === 0
              ? "ツールを登録すると、工程ごとにアプリやページを自動で開けます。"
              : "工程ごとに、始めるときに開くアプリ・ページを設定しています。AIチャットで「2番目は〜を開いて」と相談することもできます。"}
          </p>
          {tools.length === 0 ? (
            <Button variant="outline" size="sm" onClick={() => navigate("/tools?setup=1")}>
              <Wrench /> ツールを登録
            </Button>
          ) : (
            <Button variant="outline" size="sm" onClick={suggest} disabled={suggesting || regenerating}>
              {suggesting ? <Loader2 className="animate-spin" /> : <Wand2 />} 作業環境をAIで提案
            </Button>
          )}
        </div>
      )}

      {/* 工程リスト */}
      <div className="mt-6">
        {regenerating ? (
          <StepSkeleton count={project.steps.length} />
        ) : (
          <ol key={`${project.draft_revision}`}>
            {displaySteps.map((s, i) => (
              <StepCard
                key={s.id}
                step={s}
                index={i}
                delay={isDraft ? i * 70 : 0}
                footer={
                  !proposal &&
                  project.status !== "completed" &&
                  (tools.length > 0 || s.environment.app_ids.length + s.environment.open_urls.length > 0 || (s.environment.suggested_tools ?? []).length > 0) ? (
                    <EnvironmentChips
                      env={normalizeEnv(s.environment)}
                      tools={tools}
                      onEdit={() => setEnvStep(s)}
                      onAdopt={adoptSuggestion}
                      onDismiss={(sg) => dismissSuggestion(s, sg)}
                    />
                  ) : undefined
                }
              />
            ))}
          </ol>
        )}
      </div>

      {/* アクションバー */}
      <div className="pb-safe sticky bottom-16 z-20 -mx-4 mt-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:bottom-0 sm:mx-0 sm:rounded-t-2xl sm:border-x sm:px-4">
        {proposal && (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => chat.discard(proposal.id)} disabled={chat.busyId === proposal.id}>
              <X /> 破棄
            </Button>
            <Button className="flex-[2] sm:ml-auto sm:flex-none sm:px-8" onClick={() => chat.apply(proposal.id)} disabled={chat.busyId === proposal.id}>
              {chat.busyId === proposal.id ? <Loader2 className="animate-spin" /> : <Check />}
              変更を反映する
            </Button>
          </div>
        )}
        {!proposal && isDraft && (
          <div className="flex gap-2">
            <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setRegenOpen(true)} disabled={busy || regenerating}>
              <RefreshCw className={cn(regenerating && "animate-spin")} /> 作り直す
            </Button>
            <Button className="flex-[2] sm:ml-auto sm:flex-none sm:px-8" onClick={confirm} disabled={busy || regenerating}>
              {busy ? <Loader2 className="animate-spin" /> : <Check />}
              この計画で確定
            </Button>
          </div>
        )}
        {!proposal && isReady && (
          <Button size="lg" className="w-full" onClick={start} disabled={busy}>
            <Play className="fill-current" /> 最初の工程を始める
          </Button>
        )}
        {!proposal && project.status === "active" && (
          <Button size="lg" className="w-full" onClick={() => navigate(`/projects/${project.id}/focus`)}>
            <Play className="fill-current" /> 作業に戻る
          </Button>
        )}
        {!proposal && project.status === "completed" && (
          <Button size="lg" variant="outline" className="w-full" onClick={() => navigate("/")}>
            <Sparkles /> 新しい目標を分解する
          </Button>
        )}
      </div>

      </div>

      {/* PC：右側にAIチャットを常時表示 */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 h-[calc(100dvh-8rem)] overflow-hidden rounded-2xl border bg-card shadow-sm">
          <ChatPanel chat={chat} project={project} context="plan" className="h-full" />
        </div>
      </aside>

      {/* スマホ・タブレット：AIに相談ボタン → 下からのシート */}
      {project.status !== "completed" && (
        <button
          onClick={() => setChatOpen(true)}
          className="fixed bottom-[9.5rem] right-4 z-30 flex items-center gap-2 rounded-full bg-foreground px-4 py-3 text-sm font-bold text-background shadow-lg transition-transform active:scale-95 sm:bottom-24 lg:hidden"
        >
          <MessageSquareText className="h-4 w-4" />
          AIと調整
          {proposal && <span className="h-2 w-2 rounded-full bg-primary ring-2 ring-foreground" aria-label="未反映の変更案あり" />}
        </button>
      )}
      <Dialog open={chatOpen} onOpenChange={setChatOpen}>
        <DialogContent className="flex h-[88dvh] flex-col gap-0 p-0 pb-[env(safe-area-inset-bottom)] sm:h-[680px] sm:max-w-lg sm:p-0">
          <DialogTitle className="sr-only">AIと計画を調整</DialogTitle>
          <DialogDescription className="sr-only">工程の追加・削除・修正をAIに依頼できます</DialogDescription>
          <ChatPanel chat={chat} project={project} context="plan" className="min-h-0 flex-1" />
        </DialogContent>
      </Dialog>

      <EnvironmentDialog
        open={!!envStep}
        onOpenChange={(v) => !v && setEnvStep(null)}
        step={envStep}
        tools={tools}
        bindings={bindings}
        onSave={(env) => saveEnvironment(envStep!.id, env)}
      />

      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>計画を作り直す</DialogTitle>
            <DialogDescription>要望があれば一言どうぞ（空欄でもOK）。今の下書きは置き換えられます。</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Input value={hint} onChange={(e) => setHint(e.target.value)} placeholder="例：もっと細かく" maxLength={60} />
            <div className="flex flex-wrap gap-2">
              {HINTS.map((h) => (
                <button
                  key={h}
                  onClick={() => setHint(h)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    hint === h ? "border-primary bg-accent text-primary" : "text-muted-foreground hover:border-primary/40"
                  )}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRegenOpen(false)}>
              キャンセル
            </Button>
            <Button onClick={regenerate}>
              <RefreshCw /> 作り直す
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
