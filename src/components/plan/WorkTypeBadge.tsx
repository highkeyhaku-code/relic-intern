import { Coffee, Monitor } from "lucide-react";
import { WORK_TYPE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WorkType } from "@/types/domain";

export function WorkTypeBadge({ type, className }: { type: WorkType; className?: string }) {
  const Icon = type === "pc" ? Monitor : Coffee;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold",
        type === "pc" ? "bg-pc-soft text-pc" : "bg-offline-soft text-offline",
        className
      )}
    >
      <Icon className="h-3 w-3" />
      {WORK_TYPE_LABEL[type]}
    </span>
  );
}
