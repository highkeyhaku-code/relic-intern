import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, FolderOpen, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { repository } from "@/lib/repository";
import { STATUS_LABEL, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Project, ProjectStatus, ProjectWithSteps } from "@/types/domain";

const STATUS_STYLE: Record<ProjectStatus, string> = {
  drafting: "border border-dashed border-primary/50 bg-accent text-primary",
  ready: "bg-secondary text-secondary-foreground",
  active: "bg-primary text-primary-foreground",
  completed: "bg-success/15 text-success",
  archived: "bg-muted text-muted-foreground",
};

function linkFor(p: Project) {
  if (p.status === "active") return `/projects/${p.id}/focus`;
  if (p.status === "completed") return `/projects/${p.id}/complete`;
  return `/projects/${p.id}/plan`;
}

export default function ProjectsPage() {
  const [items, setItems] = useState<ProjectWithSteps[] | null>(null);

  const load = async () => {
    const list = await repository.listProjects();
    const full = await Promise.all(list.map((p) => repository.getProject(p.id)));
    setItems(full.filter((p): p is ProjectWithSteps => !!p));
  };

  useEffect(() => {
    load();
  }, []);

  const remove = async (p: Project) => {
    if (!window.confirm(`「${p.title}」を削除しますか？この操作は取り消せません。`)) return;
    await repository.deleteProject(p.id);
    toast("削除しました");
    load();
  };

  return (
    <div className="mx-auto max-w-2xl px-4 pt-6 sm:px-6 sm:pt-10">
      <h1 className="text-2xl font-black sm:text-3xl">履歴</h1>
      <p className="mt-1 text-sm text-muted-foreground">これまでに分解した目標の一覧です。</p>

      <div className="mt-6 space-y-3">
        {items === null &&
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="ghost-shimmer h-24 rounded-2xl border border-dashed bg-card/50" />)}

        {items?.length === 0 && (
          <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/60 px-6 py-14 text-center">
            <FolderOpen className="h-10 w-10 text-muted-foreground/60" />
            <p className="mt-4 font-bold">まだ目標がありません</p>
            <p className="mt-1 text-sm text-muted-foreground">最初の目標を入力して、工程に分解してみましょう。</p>
            <Button className="mt-6" asChild>
              <Link to="/">
                <Sparkles /> 目標を分解する
              </Link>
            </Button>
          </div>
        )}

        {items?.map((p) => {
          const done = p.steps.filter((s) => s.status === "done").length;
          return (
            <div key={p.id} className="group relative rounded-2xl border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
              <Link to={linkFor(p)} className="absolute inset-0 rounded-2xl" aria-label={`${p.title}を開く`} />
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[p.status])}>{STATUS_LABEL[p.status]}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(p.updated_at)}</span>
                  </div>
                  <p className="mt-1.5 truncate font-bold">{p.title}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative z-10 h-9 w-9 text-muted-foreground hover:text-destructive"
                  onClick={() => remove(p)}
                  aria-label="削除"
                >
                  <Trash2 />
                </Button>
                <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
              </div>
              <div className="mt-3 flex items-center gap-3">
                <Progress value={(done / Math.max(1, p.steps.length)) * 100} className="h-1.5" indicatorClassName={p.status === "completed" ? "bg-success" : undefined} />
                <span className="shrink-0 font-mono text-xs text-muted-foreground">
                  {done}/{p.steps.length}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
