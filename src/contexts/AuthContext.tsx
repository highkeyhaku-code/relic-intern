import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { isDesktop } from "@/lib/desktop";

/** メールのリンクを開く先。デスクトップ版（app://）はブラウザで開けないので Web 版の URL を使う */
const siteUrl = () => (isDesktop ? (import.meta.env.VITE_SITE_URL as string | undefined) || "http://localhost:5173" : window.location.origin);

/**
 * 認証（フェーズ2）
 * - Supabase 未設定（ローカルモード）のときは「ログイン不要」として常に通す
 */
interface AuthContextValue {
  /** Supabase が設定されているか（false ならログイン不要のローカルモード） */
  enabled: boolean;
  session: Session | null;
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Supabase のエラーメッセージを日本語に */
function translate(message: string): string {
  if (/Invalid login credentials/i.test(message)) return "メールアドレスまたはパスワードが違います";
  if (/Email not confirmed/i.test(message)) return "メールアドレスの確認が済んでいません。届いたメールのリンクを開いてください";
  if (/User already registered/i.test(message)) return "このメールアドレスはすでに登録されています";
  if (/Password should be at least/i.test(message)) return "パスワードは6文字以上にしてください";
  if (/rate limit/i.test(message)) return "短時間に操作が集中しました。しばらく待ってからお試しください";
  if (/Unable to validate email|invalid format/i.test(message)) return "メールアドレスの形式が正しくありません";
  if (/Failed to fetch|NetworkError/i.test(message)) return "サーバーに接続できませんでした。通信環境を確認してください";
  return message;
}

function check(error: { message: string } | null) {
  if (error) throw new Error(translate(error.message));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(!!supabase);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const value: AuthContextValue = {
    enabled: !!supabase,
    session,
    user: session?.user ?? null,
    loading,
    async signIn(email, password) {
      const { error } = await supabase!.auth.signInWithPassword({ email, password });
      check(error);
    },
    async signUp(email, password) {
      const { data, error } = await supabase!.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${siteUrl()}/` },
      });
      check(error);
      return { needsConfirmation: !data.session };
    },
    async signOut() {
      const { error } = await supabase!.auth.signOut();
      check(error);
    },
    async sendPasswordReset(email) {
      const { error } = await supabase!.auth.resetPasswordForEmail(email, { redirectTo: `${siteUrl()}/reset-password` });
      check(error);
    },
    async updatePassword(password) {
      const { error } = await supabase!.auth.updateUser({ password });
      check(error);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth は AuthProvider の中で使ってください");
  return ctx;
}
