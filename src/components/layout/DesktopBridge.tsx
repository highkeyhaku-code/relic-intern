import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { desktop } from "@/lib/desktop";

/** デスクトップ版：ウィジェットやトレイからの「この画面を開いて」をメイン画面で受け取る */
export function DesktopBridge() {
  const navigate = useNavigate();
  useEffect(() => desktop?.onNavigate((route) => navigate(route)), [navigate]);
  return null;
}
