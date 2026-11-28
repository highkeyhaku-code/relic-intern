import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { PageLoader } from "./PageLoader";

/** クラウドモードでは未ログインならログイン画面へ。ローカルモードは素通し */
export function RequireAuth() {
  const { enabled, session, loading } = useAuth();
  const location = useLocation();
  if (!enabled) return <Outlet />;
  if (loading) return <PageLoader />;
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** ログイン済みでログイン画面に来たらホームへ */
export function GuestOnly() {
  const { enabled, session, loading } = useAuth();
  if (!enabled) return <Navigate to="/" replace />;
  if (loading) return <PageLoader />;
  if (session) return <Navigate to="/" replace />;
  return <Outlet />;
}
