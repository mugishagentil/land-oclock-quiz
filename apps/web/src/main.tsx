import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfirmProvider } from "./components/confirm";
import { ToastProvider } from "./components/toast";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { LoginPage } from "./pages/admin/LoginPage";
import { NewQuizPage } from "./pages/admin/NewQuizPage";
import { QuizDetailPage } from "./pages/admin/QuizDetailPage";
import { QuizzesPage } from "./pages/admin/QuizzesPage";
import { HostPage } from "./pages/HostPage";
import { JoinPage } from "./pages/JoinPage";
import { NotFound } from "./pages/NotFound";
import { PlayPage } from "./pages/PlayPage";
import "./styles.css";

const router = createBrowserRouter([
  { path: "/", element: <JoinPage /> },
  { path: "/q/:code", element: <PlayPage /> },
  { path: "/host/:code", element: <HostPage /> },
  { path: "/admin/login", element: <LoginPage /> },
  {
    path: "/admin",
    element: <AdminLayout />,
    children: [
      { index: true, element: <QuizzesPage /> },
      { path: "quizzes/new", element: <NewQuizPage /> },
      { path: "quizzes/:id", element: <QuizDetailPage /> },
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
