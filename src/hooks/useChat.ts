import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AIError, ai } from "@/lib/ai";
import { repository } from "@/lib/repository";
import type { ChatContext, ChatMessage, ProjectWithSteps, Tool } from "@/types/domain";
import { notifyProjectChanged } from "@/lib/sync";

/**
 * AIとの対話（フェーズ1）
 * - AIの変更案は必ず pending（下書き）として保存し、反映するまで工程は変わらない
 * - 反映直後は「元に戻す」で取り消せる
 */
export function useChat(project: ProjectWithSteps | null, onProjectChange: (p: ProjectWithSteps) => void, context: ChatContext) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [tools, setTools] = useState<Tool[]>([]);
  const projectId = project?.id;

  useEffect(() => {
    if (projectId) repository.listMessages(projectId).then(setMessages);
    // 作業環境の相談のため、登録済みツールも読んでおく
    repository.listTools().then(setTools).catch(() => setTools([]));
  }, [projectId]);

  const reload = useCallback(async () => {
    if (projectId) setMessages(await repository.listMessages(projectId));
  }, [projectId]);

  const pending = useMemo(() => [...messages].reverse().find((m) => m.proposal_status === "pending") ?? null, [messages]);

  const send = useCallback(
    async (text: string) => {
      if (!project || !text.trim() || sending) return;
      setSending(true);
      try {
        const userMsg = await repository.addMessage({
          project_id: project.id,
          role: "user",
          content: text.trim(),
          context,
          step_id: project.current_step_id,
          operations: null,
          proposal_status: null,
          snapshot: null,
        });
        setMessages((prev) => [...prev, userMsg]);
        const result = await ai.chat({
          goal: project.goal,
          steps: project.steps,
          current_step_id: project.current_step_id,
          context,
          message: text.trim(),
          history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          tools: tools.map(({ id, name, kind, url }) => ({ id, name, kind, url })),
        });
        await repository.addMessage({
          project_id: project.id,
          role: "assistant",
          content: result.reply,
          context,
          step_id: project.current_step_id,
          operations: result.operations.length ? result.operations : null,
          proposal_status: result.operations.length ? "pending" : null,
          snapshot: null,
        });
        await reload();
      } catch (e) {
        toast.error(e instanceof AIError ? e.message : "AIの応答に失敗しました。もう一度お試しください。");
      } finally {
        setSending(false);
      }
    },
    [project, sending, context, messages, reload, tools]
  );

  const revert = useCallback(
    async (messageId: string) => {
      if (!project) return;
      setBusyId(messageId);
      try {
        const { project: p } = await repository.revertProposal(project.id, messageId);
        onProjectChange(p);
        notifyProjectChanged(p.id);
        await reload();
        toast("変更を取り消しました");
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "取り消せませんでした");
      } finally {
        setBusyId(null);
      }
    },
    [project, onProjectChange, reload]
  );

  const apply = useCallback(
    async (messageId: string) => {
      if (!project) return;
      setBusyId(messageId);
      try {
        const { project: p } = await repository.applyProposal(project.id, messageId);
        onProjectChange(p);
        notifyProjectChanged(p.id);
        await reload();
        toast.success("変更を反映しました", {
          id: "proposal-applied",
          action: { label: "元に戻す", onClick: () => revert(messageId) },
        });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "反映できませんでした");
      } finally {
        setBusyId(null);
      }
    },
    [project, onProjectChange, reload, revert]
  );

  const discard = useCallback(
    async (messageId: string) => {
      setBusyId(messageId);
      try {
        await repository.discardProposal(messageId);
        await reload();
      } finally {
        setBusyId(null);
      }
    },
    [reload]
  );

  /** 最後に反映した変更（「元に戻す」を出してよいもの） */
  const lastAppliedId = useMemo(() => [...messages].reverse().find((m) => m.proposal_status === "applied")?.id ?? null, [messages]);

  return { messages, sending, busyId, pending, lastAppliedId, send, apply, discard, revert, tools };
}

export type ChatController = ReturnType<typeof useChat>;
