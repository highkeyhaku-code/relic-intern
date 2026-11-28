import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, MailCheck, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { AuthLayout, FormError } from "./AuthLayout";

export default function SignupPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("パスワードは8文字以上にしてください");
    if (password !== confirm) return setError("確認用のパスワードが一致しません");
    setError(null);
    setLoading(true);
    try {
      const { needsConfirmation } = await signUp(email.trim(), password);
      if (needsConfirmation) setSentTo(email.trim());
      else navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "登録に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  if (sentTo) {
    return (
      <AuthLayout title="確認メールを送りました" footer={<Link to="/login" className="font-semibold text-primary hover:underline">ログイン画面へ</Link>}>
        <div className="flex flex-col items-center text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent">
            <MailCheck className="h-7 w-7 text-primary" />
          </div>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            <strong className="text-foreground">{sentTo}</strong> に確認メールを送信しました。メール内のリンクを開くと登録が完了します。
          </p>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="新規登録"
      description="アカウントを作ると、計画がクラウドに保存され、どの端末からでも続きを進められます。"
      footer={
        <>
          すでにアカウントをお持ちの方は{" "}
          <Link to="/login" className="font-semibold text-primary hover:underline">
            ログイン
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email">メールアドレス</Label>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password">パスワード（8文字以上）</Label>
          <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm">パスワード（確認）</Label>
          <Input id="confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        <FormError message={error} />
        <Button type="submit" className="w-full" size="lg" disabled={loading}>
          {loading ? <Loader2 className="animate-spin" /> : <UserPlus />}
          登録する
        </Button>
        <p className="text-center text-[11px] leading-relaxed text-muted-foreground">計画とAIとの会話は、あなただけがアクセスできる状態で保存されます。</p>
      </form>
    </AuthLayout>
  );
}
