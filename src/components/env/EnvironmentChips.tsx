import { AppWindow, Columns2, EyeOff, Maximize, PanelsTopLeft, Settings2 } from "lucide-react";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { browserModeOf, hasEnvironment, hostOf } from "@/lib/environment";
import { cn } from "@/lib/utils";
import type { StepEnvironment, Tool } from "@/types/domain";

/** 工程カードの下に出す「この工程で開くもの」 */
export function EnvironmentChips({ env, tools, onEdit, className }: { env: StepEnvironment; tools: Tool[]; onEdit?: () => void; className?: string }) {
  const byId = new Map(tools.map((t) => [t.id, t]));
  const items = [
    ...env.app_ids.map((id) => byId.get(id)).filter((t): t is Tool => !!t).map((t) => ({ key: t.id, kind: t.kind, label: t.name })),
    ...env.open_urls.map((u) => ({ key: u, kind: "url" as const, label: hostOf(u) })),
  ];
  if (!hasEnvironment(env) && !onEdit) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {items.map((i) => (
        <span key={i.key} className="inline-flex max-w-[180px] items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
          <ToolIcon kind={i.kind} className="h-3 w-3" />
          <span className="truncate">{i.label}</span>
        </span>
      ))}
      {items.length > 0 && env.window_layout && env.window_layout !== "none" && (
        <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground">
          {env.window_layout === "split" ? <Columns2 className="h-3 w-3" /> : <Maximize className="h-3 w-3" />}
          {env.window_layout === "split" ? "左右に並べる" : "大きく表示"}
        </span>
      )}
      {items.filter((i) => i.kind === "url" || i.kind === "site").length >= 2 && (
        <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground">
          {browserModeOf(env) === "windows" ? <PanelsTopLeft className="h-3 w-3" /> : <AppWindow className="h-3 w-3" />}
          {browserModeOf(env) === "windows" ? "ページは別ウィンドウ" : "ページはタブ"}
        </span>
      )}
      {items.length > 0 && env.hide_others && (
        <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground">
          <EyeOff className="h-3 w-3" /> 他は最小化
        </span>
      )}
      {onEdit && (
        <button onClick={onEdit} className="inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:border-primary/50 hover:text-primary">
          <Settings2 className="h-3 w-3" />
          {items.length ? "作業環境を編集" : "作業環境を設定"}
        </button>
      )}
    </div>
  );
}
