import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Archive, ArchiveRestore, ArrowRight, FolderOpen, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { LocalImportBanner } from "@/components/layout/LocalImportBanner";
import { repository } from "@/lib/repository";
import { notifyProjectChanged, useProjectSync, useRefreshOnFocus } from "@/lib/sync";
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

type Tab = "open" | "completed" | "archived";
const TABS: { id: Tab; label: string; match: (s: ProjectStatus) => boolean }[] = [
  { id: "open", label: "進行中", match: (s) => s === "drafting" || s === "ready" || s === "active" },
  { id: "completed", label: "完了", match: (s) => s === "completed" },
  { id: "archived", label: "アーカイブ", match: (s) => s === "archived" },
];

const EMPTY: Record<Tab, string> = {
  open: "進行中のプロジェクトはありません。新しい目標を分解してみましょう。",
  completed: "完了したプロジェクトはまだありません。",
  archived: "アーカイブしたプロジェクトはありません。",
};

function linkFor(p: Project) {
  if (p.status === "active") return `/projects/${p.id}/focus`;
  if (p.status === "completed") return `/projects/${p.id}/complete`;
  return `/projects/${p.id}/plan`;
}

export default function ProjectsPage() {
  const [items, setItems] = useState<ProjectWithSteps[] | null>(null);
  const [tab, setTab] = useState<Tab>("open");

  const load = useCallback(async () => {
    try {
      setItems(await repository.listProjects());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "読み込みに失敗しました");
      setItems([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useRefreshOnFocus(load);
  useProjectSync(() => load());

  const visible = useMemo(() => items?.filter((p) => TABS.find((t) => t.id === tab)!.match(p.status)) ?? null, [items, tab]);

  const archive = async (p: Project, archived: boolean) => {
    try {
      await repository.setArchived(p.id, archived);
      notifyProjectChanged(p.id);
      toast(archived ? "アーカイブしました" : "アーカイブから戻しました");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "更新に失敗しました");
    }
  };

  const remove = async (p: Project) => {
    if (!window.confirm(`「${p.title}」を削除しますか？工程とAIとの会話も削除され、元に戻せません。`)) return;
    try {
      await repository.deleteProject(p.id);
      notifyProjectChanged(p.id);
      toast("削除しました");
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "削除に失敗しました");
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 pt-6 sm:px-6 sm:pt-10">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black sm:text-3xl">プロジェクト</h1>
          <p className="mt-1 text-sm text-muted-foreground">複数の目標を並行して進められます。</p>
        </div>
        <Button asChild className="shrink-0">
          <Link to="/">
            <Plus /> <span className="hidden sm:inline">新しい目標</span>
            <span className="sm:hidden">新規</span>
          </Link>
        </Button>
      </div>

      <div className="mt-6">
        <LocalImportBanner onImported={load} />
      </div>

      <div role="tablist" aria-label="プロジェクトの状態" className="flex gap-1 rounded-xl bg-secondary p-1">
        {TABS.map((t) => {
          const count = items?.filter((p) => t.match(p.status)).length ?? 0;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-all",
                tab === t.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
              <span className={cn("rounded-full px-1.5 font-mono text-[11px]", tab === t.id ? "bg-accent text-primary" : "bg-background/60")}>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 space-y-3">
        {visible === null &&
          Array.from({ length: 3 }).map((_, i) => <div key={i} className="ghost-shimmer h-28 rounded-2xl border border-dashed bg-card/50" />)}

        {visible?.length === 0 && (
          <div className="flex flex-col items-center rounded-2xl border border-dashed bg-card/60 px-6 py-14 text-center">
            <FolderOpen className="h-10 w-10 text-muted-foreground/60" />
            <p className="mt-4 text-sm text-muted-foreground">{EMPTY[tab]}</p>
          </div>
        )}

        {visible?.map((p) => {
          const done = p.steps.filter((s) => s.status === "done").length;
          const current = p.steps.find((s) => s.id === p.current_step_id);
          const archived = p.status === "archived";
          return (
            <div key={p.id} className="group relative rounded-2xl border bg-card p-4 shadow-sm transition-all hover:border-primary/40 hover:shadow-md">
              <Link to={linkFor(p)} className="absolute inset-0 rounded-2xl" aria-label={`${p.title}を開く`} />
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", STATUS_STYLE[p.status])}>{STATUS_LABEL[p.status]}</span>
                    <span className="text-xs text-muted-foreground">{formatDate(p.updated_at)} 更新</span>
                  </div>
                  <p className="mt-1.5 truncate font-bold">{p.title}</p>
                  {current && <p className="mt-0.5 truncate text-xs text-muted-foreground">いまの工程：{current.title}</p>}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative z-10 h-9 w-9 text-muted-foreground"
                  onClick={() => archive(p, !archived)}
                  aria-label={archived ? "アーカイブから戻す" : "アーカイブ"}
                  title={archived ? "アーカイブから戻す" : "アーカイブ"}
                >
                  {archived ? <ArchiveRestore /> : <Archive />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative z-10 h-9 w-9 text-muted-foreground hover:text-destructive"
                  onClick={() => remove(p)}
                  aria-label="削除"
                  title="削除"
                >
                  <Trash2 />
                </Button>
                <ArrowRight className="mt-2.5 hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 sm:block" />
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
