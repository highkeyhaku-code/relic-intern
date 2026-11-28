import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ChevronRight, Clock, Coffee, ListOrdered, Loader2, MessageSquareText, PictureInPicture2, Rocket, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { WorkTypeBadge } from "@/components/plan/WorkTypeBadge";
import { ReferenceLinks } from "@/components/plan/ReferenceLinks";
import { PageLoader } from "@/components/layout/PageLoader";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { useChat } from "@/hooks/useChat";
import { desktop } from "@/lib/desktop";
import { pinWidgetProject } from "@/lib/sync";
import { PreflightDialog } from "@/components/env/PreflightDialog";
import { EnvironmentChips } from "@/components/env/EnvironmentChips";
import { EnvironmentDialog } from "@/components/env/EnvironmentDialog";
import { useTools } from "@/hooks/useTools";
import { buildPreflight, hasEnvironment, isPreflightEmpty, normalizeEnv, type Preflight } from "@/lib/environment";
import type { ProjectWithSteps, StepEnvironment } from "@/types/domain";
import { useProject } from "@/hooks/useProject";
import { repository } from "@/lib/repository";
import { formatDuration, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * シングルタスク表示（集中画面）
 * ナビゲーションを出さず、今やるべき工程だけを表示する。
 * フェーズ3でデスクトップの常駐ウィジェットとして同じ画面を流用する想定。
 */
export default function FocusPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { project, setProject, loading, busy, run } = useProject(id);
  const chat = useChat(project, setProject, "focus");
  const [chatOpen, setChatOpen] = useState(false);
  const { tools, bindings, loaded: toolsLoaded } = useTools();
  const [preflight, setPreflight] = useState<{ plan: Preflight; title: string; prevEnv: StepEnvironment | null } | null>(null);
  const [envEditing, setEnvEditing] = useState(false);
  const [params, setParams] = useSearchParams();
  const [celebrating, setCelebrating] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  /**
   * フェーズ4：工程の作業環境を事前確認する（デスクトップ版のみ）
   * prevEnv：直前の工程の環境（差分で「開き直さない・最小化する」を決める）
   */
  const openPreflight = (p: ProjectWithSteps, prevEnv: StepEnvironment | null) => {
    if (!desktop) return;
    const cur = p.steps.find((s) => s.id === p.current_step_id);
    if (!cur) return;
    const plan = buildPreflight(prevEnv, normalizeEnv(cur.environment), tools, bindings);
    if (!isPreflightEmpty(plan)) setPreflight({ plan, title: cur.title, prevEnv });
  };

  /** 今の工程の作業環境を保存（事前確認を開いていれば、内容を作り直す） */
  const saveCurrentEnv = async (env: StepEnvironment) => {
    if (!project?.current_step_id) return;
    const p = await run(() => repository.setStepEnvironments(project.id, { [project.current_step_id!]: env }));
    if (p && preflight) {
      setPreflight(null);
      const plan = buildPreflight(preflight.prevEnv, env, tools, bindings);
      setPreflight(isPreflightEmpty(plan) ? null : { plan, title: preflight.title, prevEnv: preflight.prevEnv });
    }
  };

  // 計画画面・ウィジェットから「?preflight=1」で来たら、読み込み後に事前確認を出す
  useEffect(() => {
    if (params.get("preflight") !== "1" || !project || !toolsLoaded || project.status !== "active") return;
    const from = params.get("from");
    // ウィジェットで完了した直後は、まだ古い状態のことがある → 次の工程に進んだ状態を読み込むまで待つ
    if (from && project.current_step_id === from) return;
    const prev = from ? project.steps.find((s) => s.id === from) : null;
    setParams({}, { replace: true });
    openPreflight(project, prev ? normalizeEnv(prev.environment) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, project, toolsLoaded]);

  // この集中画面のプロジェクトを、デスクトップのウィジェットに表示する対象にする
  useEffect(() => {
    if (project?.status === "active") pinWidgetProject(project.id);
  }, [project?.id, project?.status]);

  if (loading) return <PageLoader />;
  if (!project) return <Navigate to="/projects" replace />;
  if (project.status === "completed") return <Navigate to={`/projects/${project.id}/complete`} replace />;
  if (project.status !== "active") return <Navigate to={`/projects/${project.id}/plan`} replace />;

  const steps = project.steps;
  const currentIndex = steps.findIndex((s) => s.id === project.current_step_id);
  const current = steps[currentIndex];
  const next = steps[currentIndex + 1];
  const doneCount = steps.filter((s) => s.status === "done").length;
  const offline = current?.work_type === "offline";
  const elapsed = current?.started_at ? now - new Date(current.started_at).getTime() : 0;

  const complete = async () => {
    const prevEnv = current ? normalizeEnv(current.environment) : null;
    setCelebrating(true);
    await new Promise((r) => setTimeout(r, 650));
    const p = await run(() => repository.completeCurrentStep(project.id));
    setCelebrating(false);
    if (!p) return;
    if (p.status === "completed") {
      toast.dismiss();
      navigate(`/projects/${project.id}/complete`);
    } else {
      openPreflight(p, prevEnv);
      toast.success("おつかれさま！次の工程へ進みます", {
        id: "step-complete", // 連続で完了しても積み重ならないよう同じIDで置き換え
        duration: 3500,
        action: { label: "取り消す", onClick: () => run(() => repository.undoLastComplete(project.id)) },
      });
    }
  };

  if (!current) return <PageLoader />;

  return (
    <div
      className={cn(
        "flex min-h-dvh flex-col transition-colors duration-700",
        offline ? "bg-gradient-to-b from-offline-soft via-[hsl(40_60%_97%)] to-background" : "bg-background"
      )}
    >
      {/* 最小限のヘッダー */}
      <header className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-4 sm:px-6 sm:pt-6">
        <Button variant="ghost" size="icon" asChild aria-label="集中モードを閉じる">
          <Link to="/">
            <X />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-muted-foreground">{project.title}</p>
          <div className="mt-1.5 flex gap-1" aria-label={`${steps.length}工程中${doneCount}工程完了`}>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className={cn(
                  "h-1.5 flex-1 rounded-full transition-all duration-500",
                  s.status === "done" ? "bg-success" : i === currentIndex ? (offline ? "bg-offline" : "bg-primary") : "bg-border"
                )}
              />
            ))}
          </div>
        </div>
        <span className="font-mono text-sm font-bold">
          {currentIndex + 1}
          <span className="text-muted-foreground">/{steps.length}</span>
        </span>
        {desktop && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="ウィジェットで続ける"
            title="ウィジェットで続ける（メイン画面を隠して、小さな窓で作業）"
            onClick={async () => {
              await desktop?.setWidgetVisible(true);
              await desktop?.hideMain();
            }}
          >
            <PictureInPicture2 />
          </Button>
        )}
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 pb-6 pt-6 sm:px-6 sm:pt-12">
        <div key={current.id} className="flex flex-1 animate-rise-in flex-col">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Now</span>
            <WorkTypeBadge type={current.work_type} />
          </div>

          <h1 className="mt-3 text-[26px] font-black leading-tight sm:text-4xl">{current.title}</h1>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground sm:text-lg">{current.description}</p>

          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm">
            <span className="inline-flex items-center gap-1.5 font-mono font-bold tabular-nums">
              <Clock className="h-4 w-4 text-muted-foreground" />
              {formatDuration(elapsed)}
            </span>
            {current.estimated_minutes && <span className="text-muted-foreground">目安 {formatMinutes(current.estimated_minutes)}</span>}
          </div>

          {desktop && (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <EnvironmentChips env={normalizeEnv(current.environment)} tools={tools} onEdit={() => setEnvEditing(true)} />
              {hasEnvironment(normalizeEnv(current.environment)) && (
                <Button variant="outline" size="sm" className="h-8" onClick={() => openPreflight(project, null)}>
                  <Rocket /> 作業環境を準備
                </Button>
              )}
            </div>
          )}

          {offline ? (
            <div className="my-8 flex flex-col items-center text-center">
              <div className="relative flex h-36 w-36 items-center justify-center sm:h-44 sm:w-44">
                <span className="absolute inset-0 animate-breathe rounded-full bg-offline/20" />
                <span className="absolute inset-5 animate-breathe rounded-full bg-offline/25 [animation-delay:1s]" />
                <Coffee className="relative h-12 w-12 text-offline" />
              </div>
              <p className="mt-6 text-lg font-bold">PCから離れて作業しましょう</p>
              <p className="mt-1 text-sm text-muted-foreground">終わったらここに戻って「完了」を押してください。</p>
            </div>
          ) : (
            current.reference_urls.length > 0 && (
              <div className="mt-8">
                <p className="mb-2 text-xs font-bold text-muted-foreground">参考リンク</p>
                <ReferenceLinks urls={current.reference_urls} size="lg" />
              </div>
            )
          )}

          {offline && current.reference_urls.length > 0 && (
            <details className="rounded-xl border bg-card/60 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold text-muted-foreground">参考リンクを見る</summary>
              <div className="mt-3">
                <ReferenceLinks urls={current.reference_urls} />
              </div>
            </details>
          )}

          <div className="mt-auto pt-10">
            {next && (
              <p className="mb-3 flex items-center gap-1 truncate text-sm text-muted-foreground">
                <ChevronRight className="h-4 w-4 shrink-0" />
                次は：<span className="truncate font-medium text-foreground/70">{next.title}</span>
              </p>
            )}
            <Button
              size="lg"
              onClick={complete}
              disabled={busy || celebrating}
              className={cn("h-16 w-full text-lg", offline && "bg-offline shadow-offline/30 hover:bg-offline/90", celebrating && "!bg-success")}
            >
              {celebrating ? <Check className="!size-6 animate-in zoom-in" strokeWidth={3} /> : busy ? <Loader2 className="animate-spin" /> : <Check className="!size-5" strokeWidth={3} />}
              {celebrating ? "完了！" : next ? "完了して次へ" : "最後の工程を完了"}
            </Button>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-1">
              <Button variant="ghost" size="sm" asChild>
                <Link to={`/projects/${project.id}/plan`}>
                  <ListOrdered /> 計画全体
                </Link>
              </Button>
              <Button variant="outline" size="sm" onClick={() => setChatOpen(true)} className="relative">
                <MessageSquareText /> AIに相談
                {chat.pending && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-background" aria-label="未反映の変更案あり" />}
              </Button>
              {doneCount > 0 && (
                <Button variant="ghost" size="sm" onClick={() => run(() => repository.undoLastComplete(project.id))} disabled={busy}>
                  <Undo2 /> 前に戻す
                </Button>
              )}
            </div>
          </div>
        </div>
      </main>

      <PreflightDialog
        preflight={envEditing ? null : preflight?.plan ?? null}
        stepTitle={preflight?.title ?? ""}
        onClose={() => setPreflight(null)}
        onEdit={() => setEnvEditing(true)}
      />
      <EnvironmentDialog open={envEditing} onOpenChange={setEnvEditing} step={current ?? null} tools={tools} bindings={bindings} onSave={saveCurrentEnv} />

      <Dialog open={chatOpen} onOpenChange={setChatOpen}>
        <DialogContent className="flex h-[88dvh] flex-col gap-0 p-0 pb-[env(safe-area-inset-bottom)] sm:h-[680px] sm:max-w-lg sm:p-0">
          <DialogTitle className="sr-only">AIに相談</DialogTitle>
          <DialogDescription className="sr-only">作業中の悩みを相談し、計画の修正案を受け取れます</DialogDescription>
          <ChatPanel chat={chat} project={project} context="focus" className="min-h-0 flex-1" />
        </DialogContent>
      </Dialog>
    </div>
  );
}
