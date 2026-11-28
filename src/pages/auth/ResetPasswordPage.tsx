import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { PageLoader } from "@/components/layout/PageLoader";
import { AuthLayout, FormError } from "./AuthLayout";

/** メールのリンクから開く画面（リンクを開いた時点で一時的にログイン状態になる） */
export default function ResetPasswordPage() {
  const { updatePassword, session, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (authLoading) return <PageLoader />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError("パスワードは8文字以上にしてください");
    setError(null);
    setLoading(true);
    try {
      await updatePassword(password);
      toast.success("パスワードを変更しました");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "変更に失敗しました");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout title="新しいパスワード" description={session ? "新しいパスワードを入力してください。" : "リンクの有効期限が切れています。もう一度再設定メールを送ってください。"}>
      {session && (
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="password">新しいパスワード（8文字以上）</Label>
            <Input id="password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <FormError message={error} />
          <Button type="submit" className="w-full" size="lg" disabled={loading}>
            {loading ? <Loader2 className="animate-spin" /> : <KeyRound />}
            変更する
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
