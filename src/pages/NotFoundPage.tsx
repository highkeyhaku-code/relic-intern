import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-6xl font-bold text-primary/30">404</p>
      <h1 className="mt-4 text-xl font-bold">ページが見つかりません</h1>
      <Button className="mt-6" asChild>
        <Link to="/">トップへ戻る</Link>
      </Button>
    </div>
  );
}
