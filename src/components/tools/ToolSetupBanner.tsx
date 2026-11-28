import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Rocket, X } from "lucide-react";
import { desktop } from "@/lib/desktop";
import { repository } from "@/lib/repository";

const KEY = "breakdown-engine:tool-setup-dismissed";

/** デスクトップ版でツールが未登録なら、初回セットアップへ案内する */
export function ToolSetupBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!desktop || localStorage.getItem(KEY) === "1") return;
    repository
      .listTools()
      .then((t) => setShow(t.length === 0))
      .catch(() => undefined);
  }, []);
  if (!show) return null;
  return (
    <div className="mb-5 flex animate-rise-in items-center gap-3 rounded-2xl border border-primary/30 bg-accent/60 p-4">
      <Rocket className="h-6 w-6 shrink-0 text-primary" />
      <p className="flex-1 text-sm leading-relaxed text-accent-foreground">
        <strong>初回セットアップ：</strong>よく使うアプリを登録すると、工程を始めるときに必要なアプリやページを自動で開いて並べられます。
      </p>
      <Link to="/tools?setup=1" className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground hover:bg-primary/90">
        登録する
      </Link>
      <button
        aria-label="閉じる"
        className="shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() => {
          localStorage.setItem(KEY, "1");
          setShow(false);
        }}
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
