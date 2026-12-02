import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider, useLocation, useParams } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfirmProvider } from "./components/confirm";
import { ToastProvider } from "./components/toast";
import { ActivityPage } from "./pages/admin/ActivityPage";
import { AllQuizzesPage } from "./pages/admin/AllQuizzesPage";
import { OverviewPage } from "./pages/admin/OverviewPage";
import { SettingsPage } from "./pages/admin/SettingsPage";
import { UserDetailPage } from "./pages/admin/UserDetailPage";
import { UsersPage } from "./pages/admin/UsersPage";
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "./pages/auth/EmailLinkPages";
import { LoginPage } from "./pages/auth/LoginPage";
import { SignupPage } from "./pages/auth/SignupPage";
import { AccountPage } from "./pages/dashboard/AccountPage";
import { CreateQuizPage } from "./pages/dashboard/CreateQuizPage";
import { AdminLayout, DashboardLayout } from "./pages/dashboard/DashboardLayout";
import { QuizBuilderPage } from "./pages/dashboard/QuizBuilderPage";
import { QuizDetailPage } from "./pages/dashboard/QuizDetailPage";
import { QuizzesPage } from "./pages/dashboard/QuizzesPage";
import { UploadQuizPage } from "./pages/dashboard/UploadQuizPage";
import { HostPage } from "./pages/HostPage";
import { JoinPage } from "./pages/JoinPage";
import { LegalPage } from "./pages/LegalPage";
import { NotFound } from "./pages/NotFound";
import { PlayPage } from "./pages/PlayPage";
import "./styles.css";

/** Old links (bookmarks, emails sent before creators existed) keep working. */
function OldLogin() {
  const { search } = useLocation();
  return <Navigate to={`/login${search}`} replace />;
}
function OldQuiz() {
  const { id } = useParams();
  return <Navigate to={`/dashboard/quizzes/${id}`} replace />;
}

const router = createBrowserRouter([
  { path: "/", element: <JoinPage /> },
  { path: "/q/:code", element: <PlayPage /> },
  { path: "/host/:code", element: <HostPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/verify-email", element: <VerifyEmailPage /> },
  { path: "/forgot-password", element: <ForgotPasswordPage /> },
  { path: "/reset-password", element: <ResetPasswordPage /> },
  { path: "/privacy", element: <LegalPage kind="privacy" /> },
  { path: "/terms", element: <LegalPage kind="terms" /> },
  { path: "/admin/login", element: <OldLogin /> },
  { path: "/admin/quizzes/new", element: <Navigate to="/dashboard/quizzes/new" replace /> },
  { path: "/admin/quizzes/:id", element: <OldQuiz /> },
  {
    path: "/dashboard",
    element: <DashboardLayout />,
    children: [
      { index: true, element: <QuizzesPage /> },
      { path: "quizzes/new", element: <CreateQuizPage /> },
      { path: "quizzes/new/upload", element: <UploadQuizPage /> },
      { path: "quizzes/new/blank", element: <QuizBuilderPage /> },
      { path: "quizzes/:id", element: <QuizDetailPage /> },
      { path: "quizzes/:id/edit", element: <QuizBuilderPage /> },
      { path: "account", element: <AccountPage /> },
    ],
  },
  {
    path: "/admin",
    element: <AdminLayout />,
    children: [
      { index: true, element: <OverviewPage /> },
      { path: "users", element: <UsersPage /> },
      { path: "users/:id", element: <UserDetailPage /> },
      { path: "quizzes", element: <AllQuizzesPage /> },
      { path: "activity", element: <ActivityPage /> },
      { path: "settings", element: <SettingsPage /> },
    ],
  },
  { path: "*", element: <NotFound /> },
]);

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 5_000 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <RouterProvider router={router} />
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
);
