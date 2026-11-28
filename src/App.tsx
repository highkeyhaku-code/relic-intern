import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AuthProvider } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/layout/AppLayout";
import { GuestOnly, RequireAuth } from "@/components/layout/RequireAuth";
import HomePage from "@/pages/HomePage";
import PlanPage from "@/pages/PlanPage";
import FocusPage from "@/pages/FocusPage";
import CompletePage from "@/pages/CompletePage";
import ProjectsPage from "@/pages/ProjectsPage";
import SettingsPage from "@/pages/SettingsPage";
import ToolsPage from "@/pages/ToolsPage";
import NotFoundPage from "@/pages/NotFoundPage";
import LoginPage from "@/pages/auth/LoginPage";
import SignupPage from "@/pages/auth/SignupPage";
import ForgotPasswordPage from "@/pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/auth/ResetPasswordPage";
import WidgetPage from "@/pages/WidgetPage";
import { DesktopBridge } from "@/components/layout/DesktopBridge";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <DesktopBridge />
        <Routes>
          {/* 認証（Supabase 設定時のみ。ローカルモードではホームへ） */}
          <Route element={<GuestOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          {/* デスクトップ版の常駐ウィジェット（ログイン状態は画面内で案内） */}
          <Route path="/widget" element={<WidgetPage />} />

          {/* アプリ本体（クラウドモードではログイン必須） */}
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/projects" element={<ProjectsPage />} />
              <Route path="/projects/:id/plan" element={<PlanPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/tools" element={<ToolsPage />} />
            </Route>
            {/* 集中画面はナビなしの全画面 */}
            <Route path="/projects/:id/focus" element={<FocusPage />} />
            <Route path="/projects/:id/complete" element={<CompletePage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <Toaster />
      </BrowserRouter>
    </AuthProvider>
  );
}
