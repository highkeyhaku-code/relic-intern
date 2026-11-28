import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { desktop } from "@/lib/desktop";
import { repository } from "@/lib/repository";
import { useRefreshOnFocus } from "@/lib/sync";
import type { Tool, ToolBinding } from "@/types/domain";

/** 登録済みツール（1層目）と、このPCでの場所（2層目・デスクトップ版のみ） */
export function useTools() {
  const [tools, setTools] = useState<Tool[]>([]);
  const [bindings, setBindings] = useState<Record<string, ToolBinding>>({});
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [t, b] = await Promise.all([repository.listTools(), desktop ? desktop.tools.getBindings() : Promise.resolve({})]);
      setTools(t);
      setBindings(b);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "ツールの読み込みに失敗しました");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);
  useRefreshOnFocus(reload);

  return { tools, bindings, setBindings, loaded, reload };
}
