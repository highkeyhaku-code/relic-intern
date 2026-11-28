import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AppWindow, Check, Columns2, EyeOff, Loader2, Maximize, PanelsTopLeft, Plus, SquareStack, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { desktop } from "@/lib/desktop";
import { BROWSER_MODE_LABEL, LAYOUT_LABEL, browserModeOf, hostOf, normalizeEnv } from "@/lib/environment";
import { cn } from "@/lib/utils";
import type { BrowserMode, Step, StepEnvironment, Tool, ToolBinding, WindowLayout } from "@/types/domain";

/** 工程ごとの作業環境（開くツール・ページ・整列）を編集 */
export function EnvironmentDialog({
  open,
  onOpenChange,
  step,
  tools,
  bindings,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  step: Step | null;
  tools: Tool[];
  bindings: Record<string, ToolBinding>;
  onSave: (env: StepEnvironment) => Promise<void>;
}) {
  const [env, setEnv] = useState<StepEnvironment>(normalizeEnv(null));
  const [customUrl, setCustomUrl] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && step) setEnv(normalizeEnv(step.environment));
  }, [open, step]);

  if (!step) return null;
  const toggleTool = (id: string) => setEnv((e) => ({ ...e, app_ids: e.app_ids.includes(id) ? e.app_ids.filter((x) => x !== id) : [...e.app_ids, id] }));
  const toggleUrl = (url: string) => setEnv((e) => ({ ...e, open_urls: e.open_urls.includes(url) ? e.open_urls.filter((x) => x !== url) : [...e.open_urls, url] }));
  const refUrls = step.reference_urls.map((r) => r.url);
  const siteCount = env.app_ids.filter((id) => tools.find((t) => t.id === id)?.kind === "site").length;
  const pageCount = siteCount + env.open_urls.length;
  const extraUrls = env.open_urls.filter((u) => !refUrls.includes(u));
  const addUrl = () => {
    const u = customUrl.trim();
    if (!/^https?:\/\/\S+\.\S+/.test(u)) return;
    if (!env.open_urls.includes(u)) setEnv((e) => ({ ...e, open_urls: [...e.open_urls, u] }));
    setCustomUrl("");
  };
  const save = async () => {
    setSaving(true);
    try {
      const count = env.app_ids.length + env.open_urls.length;
      await onSave({ ...env, window_layout: count === 0 ? null : env.window_layout ?? (count >= 2 ? "split" : "focus") });
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>作業環境</DialogTitle>
          <DialogDescription className="line-clamp-2">「{step.title}」を始めるときに開くもの</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-5 overflow-y-auto px-1">
          {step.work_type === "offline" && (
            <p className="rounded-lg bg-offline-soft px-3 py-2 text-xs text-offline">オフライン作業の工程です。PC で開くものは通常いりません。</p>
          )}

          <section>
            <p className="mb-2 text-xs font-bold text-muted-foreground">登録済みのツール</p>
            {tools.length === 0 ? (
              <p className="rounded-lg border border-dashed px-3 py-3 text-sm text-muted-foreground">
                まだツールがありません。
                <Link to="/tools?setup=1" className="ml-1 font-semibold text-primary hover:underline" onClick={() => onOpenChange(false)}>
                  ツールを登録する
                </Link>
              </p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2">
                {tools.map((t) => {
                  const on = env.app_ids.includes(t.id);
                  const unbound = desktop && t.kind !== "site" && !bindings[t.id];
                  return (
                    <button
                      key={t.id}
                      onClick={() => toggleTool(t.id)}
                      aria-pressed={on}
                      className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors", on ? "border-primary bg-accent" : "hover:bg-secondary/60")}
                    >
                      <ToolIcon kind={t.kind} className={on ? "text-primary" : "text-muted-foreground"} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{t.name}</span>
                        {unbound && <span className="block text-[10px] text-offline">このPCで場所が未設定</span>}
                      </span>
                      {on && <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <section>
            <p className="mb-2 text-xs font-bold text-muted-foreground">開くページ</p>
            <div className="space-y-1.5">
              {step.reference_urls.map((r) => {
                const on = env.open_urls.includes(r.url);
                return (
                  <button
                    key={r.url}
                    onClick={() => toggleUrl(r.url)}
                    aria-pressed={on}
                    className={cn("flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm", on ? "border-primary bg-accent" : "hover:bg-secondary/60")}
                  >
                    <ToolIcon kind="url" className={on ? "text-primary" : "text-muted-foreground"} />
                    <span className="min-w-0 flex-1 truncate">
                      {r.title} <span className="text-xs text-muted-foreground">{hostOf(r.url)}</span>
                    </span>
                    {on && <Check className="h-4 w-4 shrink-0 text-primary" strokeWidth={3} />}
                  </button>
                );
              })}
              {extraUrls.map((u) => (
                <div key={u} className="flex items-center gap-2 rounded-lg border border-primary bg-accent px-3 py-2 text-sm">
                  <ToolIcon kind="url" className="text-primary" />
                  <span className="min-w-0 flex-1 truncate">{u}</span>
                  <button onClick={() => toggleUrl(u)} aria-label="外す" className="text-muted-foreground hover:text-destructive">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <Input value={customUrl} onChange={(e) => setCustomUrl(e.target.value)} placeholder="https://… を追加" className="h-10" onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addUrl())} />
                <Button variant="outline" className="h-10" onClick={addUrl} aria-label="URLを追加">
                  <Plus />
                </Button>
              </div>
            </div>
          </section>

          <section>
            <p className="mb-2 text-xs font-bold text-muted-foreground">画面への出し方</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(["split", "focus", "none"] as WindowLayout[]).map((l) => {
                const Icon = l === "split" ? Columns2 : l === "focus" ? Maximize : SquareStack;
                const on = (env.window_layout ?? "split") === l;
                return (
                  <button
                    key={l}
                    onClick={() => setEnv((e) => ({ ...e, window_layout: l }))}
                    aria-pressed={on}
                    className={cn("flex flex-col items-center gap-1 rounded-lg border px-2 py-2.5 text-[11px] font-medium", on ? "border-primary bg-accent text-primary" : "text-muted-foreground hover:bg-secondary/60")}
                  >
                    <Icon className="h-4 w-4" />
                    {LAYOUT_LABEL[l]}
                  </button>
                );
              })}
            </div>
            {pageCount >= 2 && (
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-bold text-muted-foreground">ブラウザのページ（{pageCount}つ）</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["windows", "tabs"] as BrowserMode[]).map((m) => {
                    const Icon = m === "windows" ? PanelsTopLeft : AppWindow;
                    const on = browserModeOf(env) === m;
                    return (
                      <button
                        key={m}
                        onClick={() => setEnv((e) => ({ ...e, browser_mode: m }))}
                        aria-pressed={on}
                        className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[11px] font-medium", on ? "border-primary bg-accent text-primary" : "text-muted-foreground hover:bg-secondary/60")}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {BROWSER_MODE_LABEL[m]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
                checked={env.hide_others}
                onChange={(e) => setEnv((x) => ({ ...x, hide_others: e.target.checked }))}
              />
              <span className="text-sm">
                <span className="flex items-center gap-1.5 font-medium">
                  <EyeOff className="h-3.5 w-3.5 text-muted-foreground" /> 計画にないウィンドウを最小化する
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">始めるときに対象を一覧で確認できます。閉じることはありません。</span>
              </span>
            </label>
          </section>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Check />} 保存
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
