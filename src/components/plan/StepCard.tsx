import { Check, Clock, Loader } from "lucide-react";
import { WorkTypeBadge } from "./WorkTypeBadge";
import { ReferenceLinks } from "./ReferenceLinks";
import { formatMinutes } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Step } from "@/types/domain";
import type { PreviewStep, StepChange } from "@/lib/plan-ops";

const CHANGE_TAG: Record<StepChange, { label: string; className: string }> = {
  added: { label: "追加", className: "bg-primary text-primary-foreground" },
  modified: { label: "修正", className: "bg-offline text-white" },
  removed: { label: "削除", className: "bg-destructive text-destructive-foreground" },
  moved: { label: "移動", className: "bg-foreground text-background" },
};

/**
 * 工程カード
 * is_draft = true のときは Ghost UI（半透明・破線・きらめき）で「AIの提案」であることを示す
 */
export function StepCard({ step, index, delay = 0, footer }: { step: Step | PreviewStep; index: number; delay?: number; footer?: React.ReactNode }) {
  const change = "change" in step ? step.change : undefined;
  const previous = "previous" in step ? step.previous : undefined;
  const removed = change === "removed";
  const ghost = step.is_draft;
  const done = step.status === "done";
  const current = step.status === "in_progress";

  return (
    <li className="relative flex gap-3 sm:gap-4 animate-rise-in" style={{ animationDelay: `${delay}ms` }}>
      {/* タイムラインの番号 */}
      <div className="flex flex-col items-center">
        <div
          className={cn(
            "z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold transition-all",
            ghost && "border border-dashed border-primary/50 bg-background text-primary/70",
            !ghost && !done && !current && "border-2 border-border bg-card text-muted-foreground",
            current && "bg-primary text-primary-foreground ring-4 ring-primary/15",
            done && "bg-success text-success-foreground"
          )}
        >
          {done ? <Check className="h-4 w-4" strokeWidth={3} /> : current ? <Loader className="h-4 w-4 animate-spin [animation-duration:3s]" /> : index + 1}
        </div>
        <div className={cn("w-px flex-1", ghost ? "border-l border-dashed border-primary/30" : "bg-border")} />
      </div>

      <div
        className={cn(
          "mb-3 min-w-0 flex-1 rounded-xl border p-4 transition-all duration-500",
          ghost && !change && "ghost-shimmer border-dashed border-primary/35 bg-card/50 opacity-[0.72]",
          // AIの変更案（下書き）：変更箇所だけ強調、削除予定は薄く取り消し線
          change && !removed && "ghost-shimmer border-2 border-dashed border-primary/60 bg-accent/40",
          removed && "border-dashed border-destructive/50 bg-destructive/5 opacity-60",
          !ghost && "bg-card shadow-sm",
          current && "border-primary/50 shadow-md shadow-primary/10",
          done && "bg-card/60"
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <WorkTypeBadge type={step.work_type} />
          {step.estimated_minutes && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Clock className="h-3 w-3" />
              {formatMinutes(step.estimated_minutes)}
            </span>
          )}
          {current && <span className="ml-auto text-[11px] font-bold text-primary">進行中</span>}
          {change && <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-bold", !current && "ml-auto", CHANGE_TAG[change].className)}>{CHANGE_TAG[change].label}</span>}
        </div>
        {previous && previous.title !== step.title && <p className="mt-2 text-xs text-muted-foreground line-through">{previous.title}</p>}
        <h3 className={cn("mt-2 text-[15px] font-bold leading-snug sm:text-base", (done || removed) && "text-muted-foreground line-through decoration-1", previous && previous.title !== step.title && "mt-0.5")}>{step.title}</h3>
        <p className={cn("mt-1 text-sm leading-relaxed text-muted-foreground", done && "line-clamp-1")}>{step.description}</p>
        {!done && step.reference_urls.length > 0 && (
          <div className="mt-3">
            <ReferenceLinks urls={step.reference_urls} disabled={ghost} />
          </div>
        )}
        {footer && !done && !removed && <div className="mt-3 border-t border-dashed pt-2.5">{footer}</div>}
      </div>
    </li>
  );
}

export function StepSkeleton({ count = 5 }: { count?: number }) {
  return (
    <ul>
      {Array.from({ length: count }).map((_, i) => (
        <li key={i} className="flex gap-4" style={{ opacity: 1 - i * 0.15 }}>
          <div className="flex flex-col items-center">
            <div className="h-8 w-8 rounded-full border border-dashed border-primary/40" />
            <div className="w-px flex-1 border-l border-dashed border-primary/25" />
          </div>
          <div className="ghost-shimmer mb-3 flex-1 rounded-xl border border-dashed border-primary/30 bg-card/40 p-4">
            <div className="h-4 w-20 rounded bg-primary/10" />
            <div className="mt-3 h-4 w-3/4 rounded bg-foreground/10" />
            <div className="mt-2 h-3 w-full rounded bg-foreground/5" />
          </div>
        </li>
      ))}
    </ul>
  );
}
