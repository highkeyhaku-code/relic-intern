import { useEffect, useMemo, useState } from "react";
import { Check, FolderSearch, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { desktop, type DetectedApp } from "@/lib/desktop";
import { cn } from "@/lib/utils";

/**
 * アプリを選んで登録する（初回セットアップ・追加）
 * このPCにインストールされているアプリの一覧から選ぶか、「参照」で実行ファイルを選ぶ
 */
export function AddAppsDialog({
  open,
  onOpenChange,
  registeredNames,
  onSubmit,
  title = "アプリを追加",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  registeredNames: Set<string>;
  onSubmit: (apps: DetectedApp[]) => Promise<void>;
  title?: string;
}) {
  const [apps, setApps] = useState<DetectedApp[] | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Map<string, DetectedApp>>(new Map());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || apps || !desktop) return;
    desktop.tools.scan().then(setApps).catch(() => setApps([]));
  }, [open, apps]);

  useEffect(() => {
    if (!open) {
      setSelected(new Map());
      setQuery("");
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (apps ?? []).filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 200);
  }, [apps, query]);

  const toggle = (a: DetectedApp) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(a.path)) next.delete(a.path);
      else next.set(a.path, a);
      return next;
    });

  const browse = async () => {
    const picked = await desktop?.tools.pick("app");
    if (picked) {
      setApps((prev) => [picked, ...(prev ?? []).filter((a) => a.path !== picked.path)]);
      setSelected((prev) => new Map(prev).set(picked.path, picked));
    }
  };

  const submit = async () => {
    setSaving(true);
    try {
      await onSubmit([...selected.values()]);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88dvh] flex-col sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>作業でよく使うアプリを選んでください。AI はここで登録したアプリの中からだけ、工程ごとに開くものを提案します。</DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="アプリ名で絞り込み" className="h-10 pl-9" aria-label="アプリ名で絞り込み" />
          </div>
          <Button variant="outline" className="h-10" onClick={browse}>
            <FolderSearch /> 参照
          </Button>
        </div>
        <div className="min-h-[200px] flex-1 overflow-y-auto rounded-xl border">
          {apps === null ? (
            <div className="flex h-48 items-center justify-center text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> このPCのアプリを探しています…
            </div>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">見つかりませんでした。「参照」から実行ファイルを選べます。</p>
          ) : (
            <ul className="divide-y">
              {filtered.map((a) => {
                const isSelected = selected.has(a.path);
                const already = registeredNames.has(a.name);
                return (
                  <li key={a.path}>
                    <button
                      disabled={already}
                      onClick={() => toggle(a)}
                      className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors hover:bg-secondary/60 disabled:opacity-50", isSelected && "bg-accent")}
                      aria-pressed={isSelected}
                    >
                      <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", isSelected && "border-primary bg-primary text-primary-foreground")}>
                        {isSelected && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                      {already && <span className="text-[11px] text-muted-foreground">登録済み</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            キャンセル
          </Button>
          <Button onClick={submit} disabled={selected.size === 0 || saving}>
            {saving ? <Loader2 className="animate-spin" /> : <Check />} {selected.size > 0 ? `${selected.size}個を登録` : "登録"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
