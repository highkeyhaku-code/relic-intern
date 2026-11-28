import { useCallback, useEffect, useState } from "react";
import { repository } from "@/lib/repository";
import type { ProjectWithSteps } from "@/types/domain";

/** プロジェクト1件の読み込みと、更新系操作のラッパー */
export function useProject(id: string | undefined) {
  const [project, setProject] = useState<ProjectWithSteps | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    repository.getProject(id).then((p) => {
      setProject(p);
      setLoading(false);
    });
  }, [id]);

  /** repository の操作を実行し、結果で state を更新 */
  const run = useCallback(async (fn: () => Promise<ProjectWithSteps>) => {
    setBusy(true);
    try {
      const p = await fn();
      setProject(p);
      return p;
    } finally {
      setBusy(false);
    }
  }, []);

  return { project, setProject, loading, busy, run };
}
