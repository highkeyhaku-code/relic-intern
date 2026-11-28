import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Check, Clock, Coffee, Loader2, Monitor, Play, RefreshCw, Sparkles, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StepCard, StepSkeleton } from "@/components/plan/StepCard";
import { PageLoader } from "@/components/layout/PageLoader";
import { useProject } from "@/hooks/useProject";
import { ai } from "@/lib/ai";
import { repository } from "@/lib/repository";
import { STATUS_LABEL, formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";

const HINTS = ["もっと細かく", "もっとざっくり", "初心者向けに"];

export default function PlanPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { project, loading, busy, run } = useProject(id);
  const [regenOpen, setRegenOpen] = useState(false);
  const [hint, setHint] = useState("");
  const [regenerating, setRegenerating] = useState(false);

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
    await run(() => repository.revertToDraft(project.id));
    toast("下書きに戻しました");
  };

  const regenerate = async () => {
    setRegenOpen(false);
    setRegenerating(true);
    try {
      const result = await ai.generateBreakdown({ goal: project.goal, hint: hint.trim() || undefined, revision: project.draft_revision + 1 });
      await run(() => repository.replaceDraftSteps(project.id, result.steps));
      setHint("");
    } catch {
      toast.error("作り直しに失敗しました");
    } finally {
      setRegenerating(false);
    }
  };

  const start = async () => {
    // 確定トーストの「元に戻す」は開始後は無効なので閉じる
    toast.dismiss();
    await run(() => repository.startNextStep(project.id));
    navigate(`/projects/${project.id}/focus`);
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 sm:pt-10">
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

      {/* 工程リスト */}
      <div className="mt-6">
        {regenerating ? (
          <StepSkeleton count={project.steps.length} />
        ) : (
          <ol key={`${project.draft_revision}`}>
            {project.steps.map((s, i) => (
              <StepCard key={s.id} step={s} index={i} delay={isDraft ? i * 70 : 0} />
            ))}
          </ol>
        )}
      </div>

      {/* アクションバー */}
      <div className="pb-safe sticky bottom-16 z-20 -mx-4 mt-2 border-t bg-background/90 px-4 py-3 backdrop-blur sm:bottom-0 sm:mx-0 sm:rounded-t-2xl sm:border-x sm:px-4">
        {isDraft && (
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
        {isReady && (
          <Button size="lg" className="w-full" onClick={start} disabled={busy}>
            <Play className="fill-current" /> 最初の工程を始める
          </Button>
        )}
        {project.status === "active" && (
          <Button size="lg" className="w-full" onClick={() => navigate(`/projects/${project.id}/focus`)}>
            <Play className="fill-current" /> 作業に戻る
          </Button>
        )}
        {project.status === "completed" && (
          <Button size="lg" variant="outline" className="w-full" onClick={() => navigate("/")}>
            <Sparkles /> 新しい目標を分解する
          </Button>
        )}
      </div>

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
