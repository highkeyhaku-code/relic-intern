import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppWindow, FileSearch, Globe, Loader2, MapPin, Plus, ShieldCheck, Stethoscope, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AddAppsDialog } from "@/components/tools/AddAppsDialog";
import { ToolIcon } from "@/components/tools/ToolIcon";
import { useTools } from "@/hooks/useTools";
import { desktop, type DetectedApp, type DiagnoseResult } from "@/lib/desktop";
import { KIND_LABEL, hostOf } from "@/lib/environment";
import { repository } from "@/lib/repository";
import { cn } from "@/lib/utils";
import type { Tool, ToolKind } from "@/types/domain";

/**
 * ツール管理（フェーズ4）
 *  1層目：ツールの名前と種類（クラウド。AI はこの中からだけ提案できる）
 *  2層目：このPCでの場所（デスクトップ版の中にだけ保存）
 */
export default function ToolsPage() {
  const { tools, bindings, setBindings, loaded, reload } = useTools();
  const [params, setParams] = useSearchParams();
  const [appsOpen, setAppsOpen] = useState(params.get("setup") === "1" && !!desktop);
  const [siteOpen, setSiteOpen] = useState(false);
  const [diag, setDiag] = useState<DiagnoseResult | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const names = useMemo(() => new Set(tools.map((t) => t.name)), [tools]);
  const setup = params.get("setup") === "1";

  const addApps = async (apps: DetectedApp[]) => {
    for (const a of apps) {
      const tool = await repository.createTool({ kind: "app", name: a.name });
      await desktop!.tools.setBinding(tool.id, { path: a.path, process_name: a.process_name });
    }
    toast.success(`${apps.length}個のアプリを登録しました`);
    if (setup) setParams({});
    reload();
  };

  const addPath = async (kind: "file" | "folder") => {
    const picked = await desktop?.tools.pick(kind);
    if (!picked) return;
    const tool = await repository.createTool({ kind, name: picked.name });
    await desktop!.tools.setBinding(tool.id, { path: picked.path, process_name: null });
    toast.success(`「${picked.name}」を登録しました`);
    reload();
  };

  const locate = async (t: Tool) => {
    const picked = await desktop?.tools.pick(t.kind === "file" || t.kind === "folder" ? t.kind : "app");
    if (!picked) return;
    setBindings(await desktop!.tools.setBinding(t.id, { path: picked.path, process_name: picked.process_name }));
    toast.success(`「${t.name}」のこのPCでの場所を設定しました`);
  };

  const remove = async (t: Tool) => {
    if (!window.confirm(`「${t.name}」の登録を削除しますか？（アプリ自体は削除されません）`)) return;
    await repository.deleteTool(t.id);
    if (desktop) await desktop.tools.setBinding(t.id, null);
    reload();
  };

  const runDiagnose = async () => {
    if (!desktop) return;
    setDiagLoading(true);
    try {
      const items = tools
        .filter((t) => t.kind === "app" && bindings[t.id]?.process_name)
        .map((t) => ({ label: t.name, process_name: bindings[t.id].process_name }));
      setDiag(await desktop.env.diagnose([...items, { label: "ブラウザ", browser: true }]));
    } finally {
      setDiagLoading(false);
    }
  };

  const groups: { kind: ToolKind; items: Tool[] }[] = (["app", "site", "file", "folder"] as ToolKind[]).map((kind) => ({ kind, items: tools.filter((t) => t.kind === kind) }));

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 pt-6 sm:px-6 sm:pt-10">
      <div>
        <h1 className="text-2xl font-black sm:text-3xl">ツール</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          工程を始めるときに自動で開くアプリ・サイト・ファイルを登録します。AI はここに登録したものの中からだけ、工程ごとに開くものを提案します。
        </p>
      </div>

      {setup && desktop && tools.length === 0 && (
        <div className="rounded-2xl border border-primary/30 bg-accent/60 p-4 text-sm leading-relaxed text-accent-foreground">
          <strong>初回セットアップ：</strong>まずは作業でよく使うアプリを選びましょう。このPCにインストールされているアプリの一覧から選べます。
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {desktop ? (
          <>
            <Button onClick={() => setAppsOpen(true)}>
              <AppWindow /> アプリを追加
            </Button>
            <Button variant="outline" onClick={() => setSiteOpen(true)}>
              <Globe /> サイトを追加
            </Button>
            <Button variant="outline" onClick={() => addPath("file")}>
              <FileSearch /> ファイル
            </Button>
            <Button variant="outline" onClick={() => addPath("folder")}>
              <Plus /> フォルダ
            </Button>
          </>
        ) : (
          <Button onClick={() => setSiteOpen(true)}>
            <Globe /> サイトを追加
          </Button>
        )}
      </div>

      {!desktop && (
        <p className="rounded-xl bg-muted/70 px-4 py-3 text-xs leading-relaxed text-muted-foreground">
          アプリ・ファイル・フォルダの登録と、このPCでの場所の設定はデスクトップ版で行います。Web 版ではサイトの登録と一覧の確認ができます。
        </p>
      )}

      <div className="space-y-4">
        {!loaded && <div className="ghost-shimmer h-24 rounded-2xl border border-dashed bg-card/50" />}
        {loaded && tools.length === 0 && (
          <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center text-sm text-muted-foreground">まだツールが登録されていません。</div>
        )}
        {groups
          .filter((g) => g.items.length > 0)
          .map((g) => (
            <Card key={g.kind}>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <ToolIcon kind={g.kind} className="text-muted-foreground" />
                  {KIND_LABEL[g.kind]}（{g.items.length}）
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0 sm:p-0">
                <ul className="divide-y">
                  {g.items.map((t) => {
                    const b = bindings[t.id];
                    return (
                      <li key={t.id} className="flex items-center gap-3 px-5 py-3 sm:px-6">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{t.name}</p>
                          <p className={cn("truncate text-xs", t.kind !== "site" && !b ? "text-offline" : "text-muted-foreground")} title={b?.path ?? t.url ?? ""}>
                            {t.kind === "site" ? hostOf(t.url ?? "") : b ? b.path : desktop ? "このPCでの場所が未設定" : "場所はデスクトップ版で設定します"}
                          </p>
                        </div>
                        {desktop && t.kind !== "site" && (
                          <Button variant="ghost" size="sm" onClick={() => locate(t)}>
                            <MapPin /> {b ? "変更" : "場所を設定"}
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive" onClick={() => remove(t)} aria-label={`${t.name}を削除`}>
                          <Trash2 />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ))}
      </div>

      {desktop && tools.some((t) => t.kind === "app") && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Stethoscope className="h-5 w-5 text-muted-foreground" /> ウィンドウ操作のテスト
            </CardTitle>
            <CardDescription>登録したアプリを起動した状態で押すと、整列・最小化の対象になるウィンドウが見つかるか確認できます（何も動かしません）。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button variant="outline" onClick={runDiagnose} disabled={diagLoading}>
              {diagLoading ? <Loader2 className="animate-spin" /> : <Stethoscope />} テストする
            </Button>
            {diag && (
              <ul className="space-y-1.5 text-sm">
                {diag.items.map((d) => (
                  <li key={d.label} className="flex items-start gap-2">
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", d.ok ? "bg-success" : "bg-muted-foreground/40")} />
                    <span className="min-w-0">
                      <strong>{d.label}</strong>
                      <span className="text-muted-foreground">（{d.process}）</span>：{d.ok ? `${d.titles.length}個のウィンドウ` : d.message ?? "起動していません"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      <p className="flex items-start gap-2 pb-4 text-xs leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        自動で開く前には必ず一覧を表示し、承認したときだけ実行します。後片付けは「最小化」だけで、アプリを閉じることはありません。このPCでの場所はクラウドに保存されません。
      </p>

      <AddAppsDialog open={appsOpen} onOpenChange={setAppsOpen} registeredNames={names} onSubmit={addApps} title={setup ? "よく使うアプリを選ぶ" : "アプリを追加"} />
      <AddSiteDialog open={siteOpen} onOpenChange={setSiteOpen} onAdded={reload} />
    </div>
  );
}

function AddSiteDialog({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (v: boolean) => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const u = url.trim();
    if (!/^https?:\/\/\S+\.\S+/.test(u)) return setError("https:// から始まる URL を入力してください");
    setSaving(true);
    try {
      await repository.createTool({ kind: "site", name: name.trim() || hostOf(u), url: u });
      toast.success("サイトを登録しました");
      setName("");
      setUrl("");
      setError(null);
      onOpenChange(false);
      onAdded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登録に失敗しました");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>サイトを追加</DialogTitle>
          <DialogDescription>よく使う Web サービス（例：Figma、Notion、Google ドキュメント）を登録します。</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="site-url">URL</Label>
            <Input id="site-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.figma.com" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="site-name">名前（空欄ならドメイン名）</Label>
            <Input id="site-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Figma" maxLength={60} />
          </div>
          {error && <p className="text-sm font-medium text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              キャンセル
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Plus />} 登録
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
