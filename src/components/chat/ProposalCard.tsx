import { ArrowUpDown, Check, Loader2, Minus, Pencil, Plus, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { describeOperations, type StepChange } from "@/lib/plan-ops";
import { cn } from "@/lib/utils";
import type { ChatMessage, Step, Tool } from "@/types/domain";

const ICON: Record<StepChange, typeof Plus> = { added: Plus, modified: Pencil, removed: Minus, moved: ArrowUpDown };
const COLOR: Record<StepChange, string> = {
  added: "bg-primary/10 text-primary",
  modified: "bg-offline-soft text-offline",
  removed: "bg-destructive/10 text-destructive",
  moved: "bg-secondary text-secondary-foreground",
};

const STATUS_TEXT: Record<string, string> = {
  applied: "反映済み",
  discarded: "破棄しました",
  superseded: "新しい案に置き換わりました",
  reverted: "取り消しました",
};

interface Props {
  message: ChatMessage;
  steps: Step[];
  tools?: Tool[];
  busy: boolean;
  canRevert: boolean;
  onApply: () => void;
  onDiscard: () => void;
  onRevert: () => void;
}

/** AIの変更案（下書き）カード */
export function ProposalCard({ message, steps, tools = [], busy, canRevert, onApply, onDiscard, onRevert }: Props) {
  if (!message.operations?.length) return null;
  const status = message.proposal_status;
  const pending = status === "pending";
  // 反映済みの案は反映前の工程（snapshot）を基準に説明する
  const toolName = (id: string) => tools.find((t) => t.id === id)?.name ?? "ツール";
  const items = describeOperations(message.snapshot ?? steps, message.operations, toolName);

  return (
    <div className={cn("mt-2 rounded-xl border bg-card p-3 text-left", pending ? "ghost-shimmer border-dashed border-primary/50" : "opacity-80")}>
      <p className={cn("mb-2 text-[11px] font-bold", pending ? "text-primary" : "text-muted-foreground")}>
        {pending ? `変更案（下書き）・${items.length}件` : STATUS_TEXT[status ?? ""] ?? ""}
      </p>
      <ul className="space-y-1.5">
        {items.map((it, i) => {
          const Icon = ICON[it.kind];
          return (
            <li key={i} className={cn("flex items-start gap-2 text-xs leading-relaxed", !pending && status !== "applied" && "line-through decoration-muted-foreground/50")}>
              <span className={cn("mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded", COLOR[it.kind])}>
                <Icon className="h-3 w-3" strokeWidth={3} />
              </span>
              <span>{it.text}</span>
            </li>
          );
        })}
      </ul>
      {pending && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" variant="ghost" className="flex-1" onClick={onDiscard} disabled={busy}>
            <X /> 破棄
          </Button>
          <Button size="sm" className="flex-[2]" onClick={onApply} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} 反映する
          </Button>
        </div>
      )}
      {status === "applied" && canRevert && (
        <Button size="sm" variant="ghost" className="mt-2 h-8 w-full text-muted-foreground" onClick={onRevert} disabled={busy}>
          <Undo2 /> 元に戻す
        </Button>
      )}
    </div>
  );
}
