import { LogoMark } from "./Logo";

export function PageLoader() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <LogoMark className="h-10 w-10 animate-pulse" />
    </div>
  );
}
