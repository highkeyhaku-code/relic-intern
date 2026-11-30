import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, AppWindow, Check, CheckCircle2, Columns2, EyeOff, Loader2, Maximize, Minimize2, PanelsTopLeft, Play, Settings2, ShieldCheck, SkipForward, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { desktop, type ActionResult, type OpenWindow } from "@/lib/desktop";
import { BROWSER_MODE_LABEL, LAYOUT_LABEL, applyInspection, inspectRequest, otherWindows, toApplyRequest, type EnvItem, type Preflight } from "@/lib/environment";
import { cn } from "@/lib/utils";

/**
 * 事前確認（フェーズ4）
 * OS を操作する前に「開くもの・最小化するもの・並べ方」を一覧で見せ、承認されたときだけ実行する（企画書 6.2）
 */
export function PreflightDialog({ preflight, stepTitle, onClose, onEdit }: { preflight: Preflight | null; stepTitle: string; onClose: () => void; onEdit?: () => void }) {
  const [running, setRunning] = useState(false);
  /** 今の状態（すでに開いているウィンドウ）を反映した一覧 */
  const [inspected, setInspected] = useState<Preflight | null>(null);
  const [results, setResults] = useState<ActionResult[] | null>(null);
  const [others, setOthers] = useState<OpenWindow[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [othersError, setOthersError] = useState<string | null>(null);

  useEffect(() => {
    if (!preflight) return;
    setResults(null);
    setOthers(null);
    setOthersError(null);
    setInspected(null);
    if (!desktop) {
      setInspected(preflight);
      return;
    }
    // すでに開いているウィンドウ・タブを調べて、開き直さないものを「すでに開いているもの」に移す（何も動かさない）
    desktop.env
      .inspect(inspectRequest(preflight))
      .then((r) => {
        const next = applyInspection(preflight, r);
        setInspected(next);
        // 計画にないウィンドウを最小化する設定なら、候補を一覧にする（承認前に見せる）
        if (next.hideOthers) {
          const candidates = otherWindows(next, r);
          setOthers(candidates);
          setChecked(new Set(candidates.map((w) => w.id)));
          if (r.error) setOthersError(r.error);
        }
      })
      .catch(() => setInspected(preflight));
  }, [preflight]);

  if (!preflight) return null;
  const p = inspected ?? preflight;
  const checking = !inspected;
  const arranging = p.layout !== "none" && p.windowCount > 0;
  const pages = [...p.open, ...p.keep].filter((i) => i.browser).length;

  /** 作業開始：メイン画面は最小化し、ウィジェットで作業する */
  const startWork = async () => {
    onClose();
    await desktop?.minimizeMain();
  };

  const approve = async () => {
    if (!desktop) return;
    setRunning(true);
    try {
      // 準備中はメイン画面が隠れるので、先にウィジェットを出しておく
      await desktop.setWidgetVisible(true);
      const res = await desktop.env.apply(toApplyRequest(p, [...checked]));
      if (res.every((r) => r.ok)) await startWork();
      else setResults(res); // うまくいかなかったものがあるときだけ、結果を見せる
    } catch (e) {
      setResults([{ action: "open", label: "実行", ok: false, message: e instanceof Error ? e.message : "実行に失敗しました" }]);
    } finally {
      setRunning(false);
    }
  };

  const toggle = (id: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open onOpenChange={(v) => !v && !running && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{results ? "うまく準備できなかったものがあります" : "作業環境を準備しますか？"}</DialogTitle>
          <DialogDescription className="line-clamp-2">「{stepTitle}」</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          {results ? (
            <ul className="space-y-2">
              {results.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-sm">
                  {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
                  <span className="min-w-0">
                    <span className="font-medium">{r.label}</span>
                    <span className="text-muted-foreground">：{r.action === "open" ? "開く" : r.action === "arrange" ? "並べる" : "最小化"}</span>
                    {r.message && <span className="block text-xs text-muted-foreground">{r.message}</span>}
                  </span>
                </li>
              ))}
              {results.length === 0 && <li className="text-sm text-muted-foreground">実行するものはありませんでした。</li>}
            </ul>
          ) : (
            <>
              {checking && (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> 開いているウィンドウ・タブを確認しています…
                </p>
              )}
              <Section title="開くもの" items={p.open} empty="新しく開くものはありません" />
              {p.keep.length > 0 && <Section title="すでに開いているもの（開き直さずに使います）" items={p.keep} muted />}
              {p.minimize.length > 0 && <Section title="最小化するもの（閉じません）" items={p.minimize} icon={<Minimize2 className="h-4 w-4 text-muted-foreground" />} muted />}

              {(arranging || pages >= 2) && (
                <div className="space-y-1.5 rounded-lg bg-muted/50 px-3 py-2.5 text-sm">
                  {arranging && (
                    <p className="flex items-center gap-2">
                      {p.layout === "split" ? <Columns2 className="h-4 w-4 text-primary" /> : <Maximize className="h-4 w-4 text-primary" />}
                      ウィンドウを<strong>{LAYOUT_LABEL[p.layout]}</strong>
                      {p.layout === "split" && <span className="text-xs text-muted-foreground">（{p.windowCount}つ）</span>}
                    </p>
                  )}
                  {pages >= 2 && (
                    <p className="flex items-center gap-2">
                      {p.browserMode === "windows" ? <PanelsTopLeft className="h-4 w-4 text-primary" /> : <AppWindow className="h-4 w-4 text-primary" />}
                      ページは<strong>{BROWSER_MODE_LABEL[p.browserMode]}</strong>
                    </p>
                  )}
                </div>
              )}

              {p.hideOthers && (
                <section>
                  <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
                    <EyeOff className="h-3.5 w-3.5" /> 計画にないウィンドウを最小化（閉じません）
                  </p>
                  {others === null ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> 開いているウィンドウを確認しています…
                    </p>
                  ) : others.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{othersError ?? "最小化するウィンドウはありません"}</p>
                  ) : (
                    <ul className="max-h-44 space-y-1 overflow-y-auto">
                      {others.map((w) => (
                        <li key={w.id}>
                          <label className="flex cursor-pointer items-center gap-2 rounded-lg border bg-muted/40 px-3 py-1.5 text-sm">
                            <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={checked.has(w.id)} onChange={() => toggle(w.id)} />
                            <span className="min-w-0 flex-1 truncate">
                              <span className="font-medium">{w.process}</span>
                              <span className="text-muted-foreground"> — {w.title}</span>
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {p.missing.length > 0 && (
                <div className="rounded-lg bg-offline-soft px-3 py-2 text-xs leading-relaxed text-offline">
                  <p className="flex items-center gap-1 font-bold">
                    <AlertTriangle className="h-3.5 w-3.5" /> このPCで場所が未設定のため開けません
                  </p>
                  <p className="mt-1">{p.missing.map((m) => m.label).join("、")}</p>
                  <Link to="/tools" className="mt-1 inline-block font-semibold underline" onClick={onClose}>
                    ツール画面で設定する
                  </Link>
                </div>
              )}
              <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                承認したものだけを実行します。アプリを閉じることはありません。準備ができたらこの画面は最小化し、ウィジェットで作業します。
              </p>
            </>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          {results ? (
            <Button onClick={startWork} className="sm:ml-auto">
              <Check /> ウィジェットで作業を始める
            </Button>
          ) : (
            <>
              {onEdit ? (
                <Button variant="ghost" onClick={onEdit} disabled={running}>
                  <Settings2 /> 作業環境を編集
                </Button>
              ) : (
                <span />
              )}
              <div className="flex flex-col-reverse gap-2 sm:ml-auto sm:flex-row">
                <Button variant="ghost" onClick={onClose} disabled={running}>
                  <SkipForward /> 開かずに進む
                </Button>
                <Button onClick={approve} disabled={running || checking}>
                  {running ? <Loader2 className="animate-spin" /> : <Play className="fill-current" />} 承認して準備する
                </Button>
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Section({ title, items, empty, icon, muted }: { title: string; items: EnvItem[]; empty?: string; icon?: React.ReactNode; muted?: boolean }) {
  return (
    <section>
      <p className="mb-1.5 text-xs font-bold text-muted-foreground">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-1">
          {items.map((i) => (
            <li key={i.key} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", muted && "bg-muted/50")}>
              {icon ?? <ToolIcon kind={i.kind} className="text-primary" />}
              <span className="min-w-0 flex-1 truncate font-medium">{i.label}</span>
              {i.browser && i.key !== "browser" && <span className="shrink-0 text-[10px] text-muted-foreground">ブラウザ</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
