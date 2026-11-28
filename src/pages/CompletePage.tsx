import { Link, Navigate, useParams } from "react-router-dom";
import { Check, Clock, ListOrdered, PartyPopper, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/layout/PageLoader";
import { useProject } from "@/hooks/useProject";
import { formatDuration } from "@/lib/format";

export default function CompletePage() {
  const { id } = useParams();
  const { project, loading } = useProject(id);

  if (loading) return <PageLoader />;
  if (!project) return <Navigate to="/projects" replace />;
  if (project.status !== "completed") return <Navigate to={`/projects/${project.id}/plan`} replace />;

  const totalMs = project.steps.reduce((a, s) => {
    if (!s.started_at || !s.completed_at) return a;
    return a + (new Date(s.completed_at).getTime() - new Date(s.started_at).getTime());
  }, 0);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-gradient-to-b from-accent via-background to-background px-4 py-10">
      <div className="w-full max-w-md animate-rise-in text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-success text-success-foreground shadow-lg shadow-success/30">
          <PartyPopper className="h-10 w-10" />
        </div>
        <p className="mt-6 text-sm font-bold text-success">ALL STEPS COMPLETED</p>
        <h1 className="mt-2 text-3xl font-black">全工程、完了です！</h1>
        <p className="mt-2 text-muted-foreground">「{project.title}」をやり切りました。</p>

        <div className="mt-8 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border bg-card p-4">
            <Check className="mx-auto h-5 w-5 text-success" />
            <p className="mt-2 font-mono text-2xl font-bold">{project.steps.length}</p>
            <p className="text-xs text-muted-foreground">完了した工程</p>
          </div>
          <div className="rounded-2xl border bg-card p-4">
            <Clock className="mx-auto h-5 w-5 text-primary" />
            <p className="mt-2 font-mono text-2xl font-bold">{formatDuration(totalMs)}</p>
            <p className="text-xs text-muted-foreground">作業時間</p>
          </div>
        </div>

        <ol className="mt-6 space-y-1.5 rounded-2xl border bg-card p-4 text-left">
          {project.steps.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-sm">
              <Check className="h-4 w-4 shrink-0 text-success" strokeWidth={3} />
              <span className="truncate">{s.title}</span>
            </li>
          ))}
        </ol>

        <div className="mt-8 flex flex-col gap-2">
          <Button size="lg" asChild>
            <Link to="/">
              <Sparkles /> 次の目標を分解する
            </Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link to={`/projects/${project.id}/plan`}>
              <ListOrdered /> 計画を振り返る
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
