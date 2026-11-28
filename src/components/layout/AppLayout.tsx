import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { FolderKanban, HardDrive, LogOut, PictureInPicture2, Settings, Sparkles, Wrench } from "lucide-react";
import { desktop } from "@/lib/desktop";
import { cn as cx } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { Logo } from "./Logo";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "新しい目標", icon: Sparkles, end: true },
  { to: "/projects", label: "プロジェクト", icon: FolderKanban, end: true },
  { to: "/tools", label: "ツール", icon: Wrench, end: true },
  { to: "/settings", label: "設定", icon: Settings, end: false },
];

export function AppLayout() {
  const { enabled, user, signOut } = useAuth();
  const navigate = useNavigate();
  const [widgetVisible, setWidgetVisible] = useState(false);

  // デスクトップ版：ウィジェットの表示状態をヘッダーのボタンに反映
  useEffect(() => {
    if (!desktop) return;
    desktop.isWidgetVisible().then(setWidgetVisible);
    return desktop.onWidgetVisibility(setWidgetVisible);
  }, []);

  const logout = async () => {
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ログアウトに失敗しました");
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
          {desktop && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => desktop?.setWidgetVisible(!widgetVisible)}
              className={cx("h-9", widgetVisible && "border-primary/50 bg-accent text-primary")}
              aria-pressed={widgetVisible}
              title="常に最前面に表示される小さなウィジェット"
            >
              <PictureInPicture2 /> <span className="hidden md:inline">ウィジェット</span>
            </Button>
          )}
          <nav className="hidden items-center gap-1 sm:flex">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.end}
                className={({ isActive }) =>
                  cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors",
                    isActive ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  )
                }
              >
                <n.icon className="h-4 w-4" />
                {n.label}
              </NavLink>
            ))}
          </nav>
          {enabled && user ? (
            <div className="hidden items-center gap-1 border-l pl-3 md:flex">
              <span className="max-w-[160px] truncate text-xs text-muted-foreground" title={user.email ?? ""}>
                {user.email}
              </span>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={logout} aria-label="ログアウト">
                <LogOut />
              </Button>
            </div>
          ) : (
            !enabled && (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-[11px] font-semibold text-muted-foreground"
                title="Supabase 未設定のため、このブラウザ内にだけ保存しています"
              >
                <HardDrive className="h-3 w-3" />
                ブラウザ保存
              </span>
            )
          )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-24 sm:pb-10">
        <Outlet />
      </main>

      {/* スマホ：ボトムナビ */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 backdrop-blur sm:hidden">
        <div className="grid h-16 grid-cols-4">
          {NAV.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.end}
              className={({ isActive }) =>
                cn("flex flex-col items-center justify-center gap-1 text-[11px] font-semibold", isActive ? "text-primary" : "text-muted-foreground")
              }
            >
              <n.icon className="h-5 w-5" />
              {n.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
