import { AppWindow, Columns2, EyeOff, Maximize, PanelsTopLeft, Plus, Settings2, Sparkles, X } from "lucide-react";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { browserModeOf, hasEnvironment, hostOf } from "@/lib/environment";
import { cn } from "@/lib/utils";
import type { StepEnvironment, SuggestedTool, Tool } from "@/types/domain";

/** 工程カードの下に出す「この工程で開くもの」 */
export function EnvironmentChips({
  env,
  tools,
  onEdit,
  onAdopt,
  onDismiss,
  className,
}: {
  env: StepEnvironment;
  tools: Tool[];
  onEdit?: () => void;
  /** 新しいツールの提案を「登録して使う」 */
  onAdopt?: (s: SuggestedTool) => void;
  onDismiss?: (s: SuggestedTool) => void;
  className?: string;
}) {
  const suggestions = onAdopt ? env.suggested_tools ?? [] : [];
  const byId = new Map(tools.map((t) => [t.id, t]));
  const items = [
    ...env.app_ids.map((id) => byId.get(id)).filter((t): t is Tool => !!t).map((t) => ({ key: t.id, kind: t.kind, label: t.name })),
    ...env.open_urls.map((u) => ({ key: u, kind: "url" as const, label: hostOf(u) })),
  ];
  if (!hasEnvironment(env) && !onEdit && suggestions.length === 0) return null;
  return (
    <div className={cn("space-y-2", className)}>
    <div className="flex flex-wrap items-center gap-1.5">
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
    {suggestions.map((sg) => (
      <div key={sg.name} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-primary/40 bg-accent/40 px-2.5 py-1.5 text-[11px]">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="font-bold text-primary">新しいツールの提案：{sg.name}</span>
        <span className="min-w-0 flex-1 basis-40 text-muted-foreground">{sg.reason}</span>
        <button
          onClick={() => onAdopt?.(sg)}
          className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-1 font-bold text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-3 w-3" /> 登録して使う
        </button>
        <button onClick={() => onDismiss?.(sg)} className="inline-flex items-center gap-0.5 text-muted-foreground hover:text-foreground" aria-label={`${sg.name}の提案を消す`}>
          <X className="h-3 w-3" /> 不要
        </button>
      </div>
    ))}
    </div>
  );
}
