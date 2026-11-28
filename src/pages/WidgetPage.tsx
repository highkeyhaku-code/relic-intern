import { useCallback, useEffect, useState } from "react";
import { Check, Coffee, LogIn, Maximize2, Monitor, Play, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { LogoMark } from "@/components/layout/Logo";
import { useAuth } from "@/contexts/AuthContext";
import { desktop } from "@/lib/desktop";
import { formatDuration } from "@/lib/format";
import { repository } from "@/lib/repository";
import { getPinnedWidgetProject, notifyProjectChanged, useProjectSync, useRefreshOnFocus } from "@/lib/sync";
import { cn } from "@/lib/utils";
import { hasEnvironment, normalizeEnv } from "@/lib/environment";
import type { ProjectWithSteps } from "@/types/domain";

/**
 * デスクトップ常駐ウィジェット（フェーズ3）
 * - 常に最前面に出る小さな窓。今の工程だけを表示し、その場で開始・完了できる
 * - マウスが乗っていないときは半透明になり、作業の邪魔をしない
 * - 表示するのは「最後に集中画面を開いたプロジェクト」（なければ進行中の最新）
 * - Web ブラウザで /widget を開いても同じ表示になる（確認用）
 */
const isOpen = (p: ProjectWithSteps) => p.status !== "completed" && p.status !== "archived";

export default function WidgetPage() {
  const { enabled, session, loading: authLoading } = useAuth();
  const [project, setProject] = useState<ProjectWithSteps | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [hover, setHover] = useState(false);
  const [now, setNow] = useState(Date.now());
  const needsLogin = enabled && !authLoading && !session;

  // ウィジェットの窓は透明なので、背景を透過させる
  useEffect(() => {
    document.documentElement.classList.add("widget-mode");
    return () => document.documentElement.classList.remove("widget-mode");
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(async () => {
    if (authLoading || (enabled && !session)) return;
    try {
      const pinned = getPinnedWidgetProject();
      let p = pinned ? await repository.getProject(pinned) : null;
      if (!p || !isOpen(p)) {
        const list = await repository.listProjects();
        const fallback = list.find((x) => x.status === "active") ?? list.find(isOpen) ?? null;
        // 固定していたプロジェクトが完了したばかりなら、他に進行中がなければ完了表示のまま
        p = fallback ?? (p?.status === "completed" ? p : null);
      }
      setProject(p);
    } catch {
      /* 一時的な通信エラーは次回の読み直しで回復 */
    } finally {
      setLoaded(true);
    }
  }, [authLoading, enabled, session]);

  useEffect(() => {
    load();
  }, [load]);
  // 他の画面での変更は即座に、別端末での変更は15秒ごとに反映
  useProjectSync(() => load());
  useRefreshOnFocus(load, 15000);

  const act = async (fn: (id: string) => Promise<ProjectWithSteps>, celebrate = false) => {
    if (!project) return;
    setBusy(true);
    try {
      if (celebrate) {
        setDone(true);
        await new Promise((r) => setTimeout(r, 600));
      }
      const prevStepId = project.current_step_id;
      const p = await fn(project.id);
      setProject(p);
      notifyProjectChanged(p.id);
      // フェーズ4：次の工程に作業環境があれば、メイン画面で事前確認（ウィジェットは小さいので）
      const next = p.steps.find((s) => s.id === p.current_step_id);
      if (desktop && p.status === "active" && next && hasEnvironment(normalizeEnv(next.environment))) {
        desktop.showMain(`/projects/${p.id}/focus?preflight=1${prevStepId ? `&from=${prevStepId}` : ""}`);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存に失敗しました");
    } finally {
      setDone(false);
      setBusy(false);
    }
  };

  const open = (route = "/") => {
    if (desktop) desktop.showMain(route);
    else window.open(route, "_blank");
  };

  const steps = project?.steps ?? [];
  const currentIndex = steps.findIndex((s) => s.id === project?.current_step_id);
  const current = steps[currentIndex];
  const offline = current?.work_type === "offline";
  const elapsed = current?.started_at ? now - new Date(current.started_at).getTime() : 0;
  const doneCount = steps.filter((s) => s.status === "done").length;

  return (
    <div className="h-screen w-screen select-none p-1.5" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <div
        className={cn(
          "flex h-full flex-col overflow-hidden rounded-2xl border bg-card/95 shadow-lg shadow-black/10 backdrop-blur transition-opacity duration-300",
          offline && "border-offline/40",
          hover || busy ? "opacity-100" : "opacity-60"
        )}
      >
        {/* ヘッダー（ここをつかんで移動） */}
        <div className="flex items-center gap-2 px-3 pt-2.5 [-webkit-app-region:drag]">
          <LogoMark className="h-4 w-4 shrink-0" />
          <p className="min-w-0 flex-1 truncate text-[11px] font-semibold text-muted-foreground">{project?.title ?? "Breakdown"}</p>
          {current && (
            <span className="font-mono text-[11px] font-bold">
              {currentIndex + 1}
              <span className="text-muted-foreground">/{steps.length}</span>
            </span>
          )}
          <div className="flex gap-0.5 [-webkit-app-region:no-drag]">
            <IconButton label="メイン画面を開く" onClick={() => open(project ? routeFor(project) : "/")}>
              <Maximize2 className="h-3.5 w-3.5" />
            </IconButton>
            {desktop && (
              <IconButton label="ウィジェットを隠す" onClick={() => desktop?.setWidgetVisible(false)}>
                <X className="h-3.5 w-3.5" />
              </IconButton>
            )}
          </div>
        </div>
        {steps.length > 0 && project?.status === "active" && (
          <div className="mt-1.5 flex gap-0.5 px-3" aria-hidden>
            {steps.map((s, i) => (
              <span
                key={s.id}
                className={cn("h-1 flex-1 rounded-full", s.status === "done" ? "bg-success" : i === currentIndex ? (offline ? "bg-offline" : "bg-primary") : "bg-border")}
              />
            ))}
          </div>
        )}

        {/* 本体 */}
        <div className="flex min-h-0 flex-1 flex-col justify-between px-3 pb-2.5 pt-2 [-webkit-app-region:no-drag]">
          {!loaded && !needsLogin ? (
            <div className="space-y-2 pt-1">
              <div className="ghost-shimmer h-3 w-20 rounded bg-muted" />
              <div className="ghost-shimmer h-4 w-full rounded bg-muted" />
            </div>
          ) : needsLogin ? (
            <Empty text="メイン画面でログインしてください" action="開く" icon={<LogIn />} onClick={() => open("/login")} />
          ) : !project ? (
            <Empty text="進行中の工程はありません" action="目標を分解" icon={<Sparkles />} onClick={() => open("/")} />
          ) : project.status === "completed" ? (
            <Empty text="🎉 全工程完了！おつかれさま" action="次の目標" icon={<Sparkles />} onClick={() => open("/")} />
          ) : project.status === "drafting" ? (
            <Empty text="AIの下書きを確認してください" action="確認する" icon={<Maximize2 />} onClick={() => open(`/projects/${project.id}/plan`)} />
          ) : project.status === "ready" ? (
            <>
              <p className="line-clamp-2 text-sm font-bold leading-snug">{steps[0]?.title}</p>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-muted-foreground">計画は確定済み・{steps.length}工程</span>
                <ActionButton onClick={() => act((id) => repository.startNextStep(id))} disabled={busy}>
                  <Play className="h-3.5 w-3.5 fill-current" /> 開始
                </ActionButton>
              </div>
            </>
          ) : current ? (
            <>
              <button className="text-left" onClick={() => open(`/projects/${project.id}/focus`)} title="集中画面で開く">
                <span className={cn("inline-flex items-center gap-1 text-[10px] font-bold", offline ? "text-offline" : "text-pc")}>
                  {offline ? <Coffee className="h-3 w-3" /> : <Monitor className="h-3 w-3" />}
                  {offline ? "PCから離れて作業中" : "PC作業"}
                </span>
                <p className="mt-0.5 line-clamp-2 text-sm font-bold leading-snug">{current.title}</p>
              </button>
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold tabular-nums text-muted-foreground">{formatDuration(elapsed)}</span>
                <ActionButton
                  onClick={() => act((id) => repository.completeCurrentStep(id), true)}
                  disabled={busy}
                  className={cn(offline && "bg-offline hover:bg-offline/90", done && "!bg-success")}
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                  {done ? "完了！" : currentIndex + 1 === steps.length ? "最後を完了" : "完了"}
                </ActionButton>
              </div>
            </>
          ) : (
            <Empty text={`${doneCount}/${steps.length} 完了`} action="開く" icon={<Maximize2 />} onClick={() => open(routeFor(project))} />
          )}
        </div>
      </div>
    </div>
  );
}

function routeFor(p: ProjectWithSteps) {
  if (p.status === "active") return `/projects/${p.id}/focus`;
  if (p.status === "completed") return `/projects/${p.id}/complete`;
  return `/projects/${p.id}/plan`;
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
      {children}
    </button>
  );
}

function ActionButton({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-sm transition-all hover:bg-primary/90 active:scale-95 disabled:opacity-60",
        className
      )}
    />
  );
}

function Empty({ text, action, icon, onClick }: { text: string; action: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <div className="flex h-full flex-col justify-center gap-2">
      <p className="text-sm font-semibold">{text}</p>
      <button onClick={onClick} className="inline-flex w-fit items-center gap-1.5 rounded-lg border bg-background px-3 py-1.5 text-xs font-bold hover:border-primary/50 [&_svg]:h-3.5 [&_svg]:w-3.5">
        {icon}
        {action}
      </button>
    </div>
  );
}
