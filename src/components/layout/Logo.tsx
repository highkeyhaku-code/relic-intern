import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-8 w-8", className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="hsl(var(--primary))" />
      <rect x="14" y="16" width="36" height="7" rx="3.5" fill="#fff" />
      <rect x="20" y="28.5" width="30" height="7" rx="3.5" fill="#fff" opacity=".75" />
      <rect x="26" y="41" width="24" height="7" rx="3.5" fill="#fff" opacity=".5" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[17px] font-extrabold tracking-tight">Breakdown</span>
        <span className="mt-0.5 text-[10px] font-medium text-muted-foreground">AI工程分解エンジン</span>
      </span>
    </Link>
  );
}
