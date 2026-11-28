import { useState } from "react";
import { CloudUpload, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cloudRepository } from "@/lib/repository";
import { clearLocalData, loadLocalStore } from "@/lib/repository/local-repository";

const DISMISS_KEY = "breakdown-engine:import-dismissed";

/** ログイン後、このブラウザに残っている計画をアカウントへ取り込む案内 */
export function LocalImportBanner({ onImported }: { onImported: () => void }) {
  const [count] = useState(() => (cloudRepository ? loadLocalStore().projects.length : 0));
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(DISMISS_KEY) === "1");
  const [loading, setLoading] = useState(false);

  if (!cloudRepository || count === 0 || hidden) return null;

  const importAll = async () => {
    setLoading(true);
    try {
      const n = await cloudRepository!.importLocal(loadLocalStore());
      clearLocalData();
      toast.success(`${n}件の計画をアカウントに取り込みました`);
      setHidden(true);
      onImported();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "取り込みに失敗しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-5 flex animate-rise-in flex-col gap-3 rounded-2xl border border-primary/30 bg-accent/60 p-4 sm:flex-row sm:items-center">
      <CloudUpload className="hidden h-6 w-6 shrink-0 text-primary sm:block" />
      <p className="flex-1 text-sm leading-relaxed text-accent-foreground">
        このブラウザに、ログイン前に作った計画が<strong>{count}件</strong>あります。アカウントに取り込むと、他の端末からも続きを進められます。
      </p>
      <div className="flex gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            sessionStorage.setItem(DISMISS_KEY, "1");
            setHidden(true);
          }}
        >
          <X /> あとで
        </Button>
        <Button size="sm" onClick={importAll} disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <CloudUpload />}
          取り込む
        </Button>
      </div>
    </div>
  );
}
