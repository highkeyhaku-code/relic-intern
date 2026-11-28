import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { repository } from "@/lib/repository";
import type { ProjectWithSteps } from "@/types/domain";

/**
 * プロジェクト1件の読み込みと、更新系操作のラッパー
 * - 別の端末・タブで進めた内容を拾えるよう、画面に戻ってきたら読み直す（フェーズ2）
 */
export function useProject(id: string | undefined) {
  const [project, setProject] = useState<ProjectWithSteps | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setProject(await repository.getProject(id));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "読み込みに失敗しました");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  /** repository の操作を実行し、結果で state を更新。失敗時はトーストを出して null */
  const run = useCallback(async (fn: () => Promise<ProjectWithSteps>): Promise<ProjectWithSteps | null> => {
    setBusy(true);
    try {
      const p = await fn();
      setProject(p);
      return p;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "保存に失敗しました");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { project, setProject, loading, busy, run, reload: load };
}
