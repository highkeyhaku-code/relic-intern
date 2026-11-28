import { AppWindow, File, Folder, Globe, Link2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ToolKind } from "@/types/domain";

export function ToolIcon({ kind, className }: { kind: ToolKind | "url"; className?: string }) {
  const Icon = kind === "app" ? AppWindow : kind === "site" ? Globe : kind === "file" ? File : kind === "folder" ? Folder : Link2;
  return <Icon className={cn("h-4 w-4 shrink-0", className)} />;
}
