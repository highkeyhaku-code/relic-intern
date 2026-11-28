import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { AppLayout } from "@/components/layout/AppLayout";
import HomePage from "@/pages/HomePage";
import PlanPage from "@/pages/PlanPage";
import FocusPage from "@/pages/FocusPage";
import CompletePage from "@/pages/CompletePage";
import ProjectsPage from "@/pages/ProjectsPage";
import SettingsPage from "@/pages/SettingsPage";
import NotFoundPage from "@/pages/NotFoundPage";

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/:id/plan" element={<PlanPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        {/* 集中画面はナビなしの全画面 */}
        <Route path="/projects/:id/focus" element={<FocusPage />} />
        <Route path="/projects/:id/complete" element={<CompletePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      <Toaster />
    </BrowserRouter>
  );
}
