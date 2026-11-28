import { ExternalLink } from "lucide-react";
import { hostname } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ReferenceUrl } from "@/types/domain";

export function ReferenceLinks({ urls, size = "sm", disabled }: { urls: ReferenceUrl[]; size?: "sm" | "lg"; disabled?: boolean }) {
  if (urls.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-2", size === "lg" && "flex-col")}>
      {urls.map((u) => (
        <li key={u.url}>
          <a
            href={u.url}
            target="_blank"
            rel="noopener noreferrer"
            tabIndex={disabled ? -1 : undefined}
            className={cn(
              "group inline-flex max-w-full items-center gap-2 rounded-lg border bg-card text-left transition-colors hover:border-primary/50 hover:bg-accent",
              size === "sm" ? "px-2.5 py-1 text-xs" : "w-full px-4 py-3 text-sm",
              disabled && "pointer-events-none"
            )}
          >
            <ExternalLink className={cn("shrink-0 text-muted-foreground group-hover:text-primary", size === "sm" ? "h-3 w-3" : "h-4 w-4")} />
            <span className="truncate font-semibold">{u.title}</span>
            <span className="truncate text-muted-foreground">{hostname(u.url)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
