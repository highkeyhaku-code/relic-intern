import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Link } from "react-router-dom";
import { ChevronRight, Cloud, Database, HardDrive, Loader2, LogOut, Monitor, MessageSquare, ShieldCheck, Trash2, Eye, History, UserRound, Wrench } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { isCloud, repository } from "@/lib/repository";
import { notifyProjectChanged } from "@/lib/sync";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { clearLocalData } from "@/lib/repository/local-repository";
import { cn } from "@/lib/utils";

const ROADMAP = [
  { phase: "MVP", title: "AI工程分解・下書き確定・シングルタスク表示", icon: Database, done: true },
  { phase: "フェーズ1", title: "AIとの対話で計画を調整・作業中の相談", icon: MessageSquare, done: true },
  { phase: "フェーズ2", title: "ログイン・クラウド保存・複数プロジェクト", icon: Cloud, done: true },
  { phase: "フェーズ3", title: "デスクトップ常駐ウィジェット", icon: Monitor, done: true },
  { phase: "フェーズ4", title: "OS自動操作（アプリ起動・URL展開・整列）", icon: Wrench, done: true, current: true },
  { phase: "フェーズ5", title: "集中の見守り・オフライン作業モード", icon: Eye },
  { phase: "フェーズ6", title: "ワークスペース保存とワンクリック復元", icon: History },
];

export default function SettingsPage() {
  const { enabled, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);

  const clearAll = async () => {
    const target = isCloud ? "アカウントに保存されたすべての計画・進捗・会話" : "このブラウザに保存されたすべての計画・進捗・会話";
    if (!window.confirm(`${target}を削除します。元に戻せません。よろしいですか？`)) return;
    setDeleting(true);
    try {
      if (isCloud) {
        const list = await repository.listProjects();
        for (const p of list) await repository.deleteProject(p.id);
      } else {
        clearLocalData();
      }
      notifyProjectChanged(null);
      toast("すべてのデータを削除しました");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "削除に失敗しました");
    } finally {
      setDeleting(false);
    }
  };

  const logout = async () => {
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ログアウトに失敗しました");
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5 px-4 pt-6 sm:px-6 sm:pt-10">
      <div>
        <h1 className="text-2xl font-black sm:text-3xl">設定</h1>
        <p className="mt-1 text-sm text-muted-foreground">データの扱いとアプリの情報</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            {enabled ? <UserRound className="h-5 w-5 text-primary" /> : <HardDrive className="h-5 w-5 text-muted-foreground" />}
            アカウント
          </CardTitle>
        </CardHeader>
        <CardContent>
          {enabled && user ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{user.email}</p>
                <p className="text-xs text-muted-foreground">クラウドに保存中・どの端末からでも続きを進められます</p>
              </div>
              <Button variant="outline" onClick={logout}>
                <LogOut /> ログアウト
              </Button>
            </div>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">
              <strong className="text-foreground">ブラウザ保存モード</strong>で動いています（ログイン不要）。
              Supabase の接続情報を設定すると、ログインとクラウド保存が使えるようになります（docs/supabase-setup.md）。
            </p>
          )}
        </CardContent>
      </Card>

      <Link to="/tools" className="flex items-center gap-3 rounded-2xl border bg-card p-5 shadow-sm transition-colors hover:border-primary/40">
        <Wrench className="h-5 w-5 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold">ツール</p>
          <p className="text-sm text-muted-foreground">工程を始めるときに自動で開くアプリ・サイト・ファイルの登録</p>
        </div>
        <ChevronRight className="h-5 w-5 text-muted-foreground" />
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-5 w-5 text-success" /> データの扱い
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-muted-foreground">
          <p>
            <strong className="text-foreground">外部送信：</strong>工程の生成・調整のため、入力した目標テキスト、AIへのメッセージ、計画中の工程の内容のみをAIサービスへ送信します。
          </p>
          <p>
            <strong className="text-foreground">保存先：</strong>
            {isCloud
              ? "計画・進捗・AIとの会話はクラウド（Supabase）に保存され、あなた本人だけがアクセスできます。"
              : "計画・進捗・AIとの会話はこのブラウザ内（localStorage）にのみ保存されます。"}
          </p>
          <p>
            <strong className="text-foreground">アカウント：</strong>
            {isCloud ? "メールアドレスとパスワードで登録します。" : "不要です。"}
          </p>
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-base">データの削除</CardTitle>
          <CardDescription>{isCloud ? "アカウントに保存された" : "このブラウザに保存された"}すべての計画・進捗・AIとの会話を削除します。</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={clearAll} disabled={deleting}>
            {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />} すべてのデータを削除
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">ロードマップ</CardTitle>
          <CardDescription>MVPから確定版へ、フェーズ単位で機能を追加していきます。</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-2">
            {ROADMAP.map((r) => (
              <li key={r.phase} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", r.done ? "bg-accent" : "bg-muted/50")}>
                <r.icon className={cn("h-4 w-4 shrink-0", r.done ? "text-primary" : "text-muted-foreground")} />
                <span className={cn("w-20 shrink-0 font-mono text-xs font-bold", r.done ? "text-primary" : "text-muted-foreground")}>{r.phase}</span>
                <span className={cn("text-sm", r.done ? "font-semibold" : "text-muted-foreground")}>{r.title}</span>
                {r.done && <span className="ml-auto shrink-0 text-xs font-bold text-primary">{"current" in r ? "現在" : "完了"}</span>}
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <p className="pb-4 text-center text-xs text-muted-foreground">Breakdown — AI-DrivenAutonomous_TaskBreakdown_Engine フェーズ4</p>
    </div>
  );
}
