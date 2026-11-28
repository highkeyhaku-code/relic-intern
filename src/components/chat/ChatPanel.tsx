import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ProposalCard } from "./ProposalCard";
import { cn } from "@/lib/utils";
import type { ChatController } from "@/hooks/useChat";
import type { ChatContext, ProjectWithSteps } from "@/types/domain";

const QUICK: Record<ChatContext, string[]> = {
  plan: ["2番目をもっと細かく分けて", "最後の工程を削除して", "『参考書を買う』を最初に追加して", "2番目の作業環境：ページはタブでまとめて"],
  focus: ["詰まった", "やる気が出ない", "時間がない", "他のウィンドウは最小化して"],
};

const INTRO: Record<ChatContext, { title: string; body: string }> = {
  plan: {
    title: "AIと計画を調整",
    body: "工程の追加・削除・修正・並べ替えや、工程ごとの作業環境（開くアプリ・ページ・並べ方）の変更を、話しかけるだけで提案します。提案は下書きとして表示され、「反映する」まで計画は変わりません。",
  },
  focus: {
    title: "作業中の相談",
    body: "詰まったとき・気が乗らないときに話しかけてください。今の工程を小さく分けるなど、計画の修正案も出します。",
  },
};

interface Props {
  chat: ChatController;
  project: ProjectWithSteps;
  context: ChatContext;
  className?: string;
}

export function ChatPanel({ chat, project, context, className }: Props) {
  const [text, setText] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const disabled = project.status === "completed";

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, chat.sending]);

  const submit = (value = text) => {
    if (!value.trim() || chat.sending || disabled) return;
    chat.send(value);
    setText("");
  };

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold">{INTRO[context].title}</p>
          <p className="truncate text-[11px] text-muted-foreground">{project.title}</p>
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {chat.messages.length === 0 && (
          <div className="rounded-xl bg-accent/60 p-3 text-xs leading-relaxed text-accent-foreground">{INTRO[context].body}</div>
        )}
        {chat.messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="flex justify-end">
              <p className="max-w-[85%] whitespace-pre-line rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">{m.content}</p>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2">
              <div className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary">
                <Bot className="h-3.5 w-3.5 text-muted-foreground" />
              </div>
              <div className="min-w-0 max-w-[90%]">
                <p className="whitespace-pre-line rounded-2xl rounded-tl-md bg-secondary/70 px-3.5 py-2 text-sm leading-relaxed">{m.content}</p>
                <ProposalCard
                  message={m}
                  steps={project.steps}
                  tools={chat.tools}
                  busy={chat.busyId === m.id}
                  canRevert={chat.lastAppliedId === m.id}
                  onApply={() => chat.apply(m.id)}
                  onDiscard={() => chat.discard(m.id)}
                  onRevert={() => chat.revert(m.id)}
                />
              </div>
            </div>
          )
        )}
        {chat.sending && (
          <div className="flex gap-2">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary">
              <Bot className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <div className="flex items-center gap-1 rounded-2xl rounded-tl-md bg-secondary/70 px-4 py-3" aria-label="AIが考えています">
              {[0, 150, 300].map((d) => (
                <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" style={{ animationDelay: `${d}ms` }} />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t p-3">
        {disabled ? (
          <p className="py-2 text-center text-xs text-muted-foreground">完了したプロジェクトは調整できません。</p>
        ) : (
          <>
            <div className="-mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3 pb-1 [scrollbar-width:none]">
              {QUICK[context].map((q) => (
                <button
                  key={q}
                  onClick={() => submit(q)}
                  disabled={chat.sending}
                  className="shrink-0 rounded-full border bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="flex items-end gap-2 rounded-xl border bg-card p-1.5 focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
                rows={1}
                maxLength={300}
                placeholder={context === "plan" ? "例：3番目を削除して" : "例：詰まった"}
                aria-label="AIへのメッセージ"
                className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-2 text-base outline-none placeholder:text-muted-foreground sm:text-sm"
              />
              <Button type="submit" size="icon" className="h-9 w-9 shrink-0 rounded-lg" disabled={!text.trim() || chat.sending} aria-label="送信">
                <ArrowUp />
              </Button>
            </form>
            <p className="mt-1.5 text-center text-[10px] text-muted-foreground">個人情報や機密情報は入力しないでください</p>
          </>
        )}
      </div>
    </div>
  );
}
