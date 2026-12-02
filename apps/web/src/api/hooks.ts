import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  activityListSchema,
  adminQuizListSchema,
  adminStatsSchema,
  adminUserDetailSchema,
  adminUserListSchema,
  adminUserSchema,
  answerResponseSchema,
  authConfigSchema,
  authResponseSchema,
  signupResponseSchema,
  siteSettingsSchema,
  createQuizResponseSchema,
  joinResponseSchema,
  leaderboardResponseSchema,
  LEADERBOARD_POLL_MS,
  playStateSchema,
  publicQuizSchema,
  quizDetailSchema,
  quizListResponseSchema,
  quizResultsSchema,
  quizSummarySchema,
  type AdminUpdateQuizBody,
  type AdminUpdateUserBody,
  type AnswerBody,
  type ChangePasswordBody,
  type CreateQuizBody,
  type CreateUserBody,
  type LoginBody,
  type QuizContentBody,
  type ResetPasswordBody,
  type SignupBody,
  type SiteSettings,
  type UpdateMeBody,
  type UpdateQuizBody,
  type User,
} from "@loc/shared";
import { api, ApiError } from "./client";

const noContent = z.undefined();

export const keys = {
  me: ["me"] as const,
  quizzes: ["quizzes"] as const,
  quiz: (id: string) => ["quiz", id] as const,
  results: (id: string) => ["results", id] as const,
  publicQuiz: (code: string) => ["play", code] as const,
  playState: (code: string) => ["play", code, "state"] as const,
  leaderboard: (code: string) => ["play", code, "leaderboard"] as const,
  authConfig: ["auth-config"] as const,
  admin: ["admin"] as const,
};

/* ---------- trainer ---------- */

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async ({ signal }) => {
      try {
        return (await api("/auth/me", authResponseSchema, { signal })).user;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 60_000,
  });
}

export function useLogin() {
  const done = useSignedIn();
  return useMutation({
    mutationFn: (body: LoginBody) => api("/auth/login", authResponseSchema, { body }),
    onSuccess: (data) => done(data.user),
  });
}

export const useAuthConfig = () =>
  useQuery({
    queryKey: keys.authConfig,
    queryFn: ({ signal }) => api("/auth/config", authConfigSchema, { signal }),
    staleTime: 5 * 60_000,
  });

/** After any sign-in: remember who is signed in and forget the previous person's data. */
function useSignedIn() {
  const qc = useQueryClient();
  return (user: User | null) => {
    qc.removeQueries({ queryKey: keys.quizzes });
    qc.removeQueries({ queryKey: keys.admin });
    if (user) qc.setQueryData(keys.me, user);
  };
}

export function useSignup() {
  const done = useSignedIn();
  return useMutation({
    mutationFn: (body: SignupBody) => api("/auth/signup", signupResponseSchema, { body }),
    onSuccess: (d) => done(d.user),
  });
}

export function useGoogleSignIn() {
  const done = useSignedIn();
  return useMutation({
    mutationFn: (credential: string) => api("/auth/google", signupResponseSchema, { body: { credential } }),
    onSuccess: (d) => done(d.user),
  });
}

export function useVerifyEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (token: string) => api("/auth/verify-email", noContent, { body: { token } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export const useResendVerification = () =>
  useMutation({ mutationFn: () => api("/auth/resend-verification", noContent, { method: "POST" }) });

export const useForgotPassword = () =>
  useMutation({ mutationFn: (email: string) => api("/auth/forgot-password", noContent, { body: { email } }) });

export function useResetPassword() {
  const done = useSignedIn();
  return useMutation({
    mutationFn: (body: ResetPasswordBody) => api("/auth/reset-password", signupResponseSchema, { body }),
    onSuccess: (d) => done(d.user),
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeBody) => api("/auth/me", authResponseSchema, { method: "PATCH", body }),
    onSuccess: (d) => qc.setQueryData(keys.me, d.user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/auth/logout", noContent, { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(keys.me, null);
      qc.removeQueries({ queryKey: keys.quizzes });
      qc.removeQueries({ queryKey: keys.admin });
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangePasswordBody) => api("/auth/password", noContent, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.me }),
  });
}

export const useQuizzes = (enabled = true, archived = false) =>
  useQuery({
    queryKey: [...keys.quizzes, archived ? "archived" : "active"],
    queryFn: ({ signal }) => api(`/quizzes${archived ? "?archived=1" : ""}`, quizListResponseSchema, { signal }),
    enabled,
  });

export const useQuiz = (id: string) =>
  useQuery({
    queryKey: keys.quiz(id),
    queryFn: ({ signal }) => api(`/quizzes/${id}`, quizDetailSchema, { signal }),
    enabled: !!id,
  });

export const useResults = (id: string) =>
  useQuery({
    queryKey: keys.results(id),
    queryFn: ({ signal }) => api(`/quizzes/${id}/results`, quizResultsSchema, { signal }),
    refetchInterval: LEADERBOARD_POLL_MS * 2,
  });

export function useCreateQuiz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateQuizBody) => api("/quizzes", createQuizResponseSchema, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.quizzes }),
  });
}

export function useUpdateQuiz(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateQuizBody) => api(`/quizzes/${id}`, quizSummarySchema, { method: "PATCH", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.quizzes });
      qc.invalidateQueries({ queryKey: keys.quiz(id) });
      qc.invalidateQueries({ queryKey: ["play"] });
    },
  });
}

/** Builder: save a new draft, replace a quiz's questions, publish, duplicate. */
export function useCreateDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: QuizContentBody) => api("/quizzes/draft", createQuizResponseSchema, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.quizzes }),
  });
}

export function useSaveContent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: QuizContentBody) => api(`/quizzes/${id}/content`, noContent, { method: "PUT", body }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.quizzes });
      qc.invalidateQueries({ queryKey: keys.quiz(id) });
    },
  });
}

export function usePublishQuiz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/quizzes/${id}/publish`, quizSummarySchema, { method: "POST" }),
    onSuccess: (_d, id) => {
      qc.invalidateQueries({ queryKey: keys.quizzes });
      qc.invalidateQueries({ queryKey: keys.quiz(id) });
    },
  });
}

export function useDuplicateQuiz(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api(`/quizzes/${id}/duplicate`, createQuizResponseSchema, { method: "POST" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.quizzes }),
  });
}

// No useDeleteQuiz: quizzes are archived (PATCH { archived: true }), never deleted.

/* ---------- students ---------- */

export const usePublicQuiz = (code: string) =>
  useQuery({
    queryKey: keys.publicQuiz(code),
    queryFn: ({ signal }) => api(`/play/${code}`, publicQuizSchema, { signal }),
    retry: (n, e) => !(e instanceof ApiError && e.status === 404) && n < 2,
  });

export const usePlayState = (code: string) =>
  useQuery({
    queryKey: keys.playState(code),
    queryFn: ({ signal }) => api(`/play/${code}/state`, playStateSchema, { signal }),
    staleTime: Infinity, // only refetch when we move on
    retry: 1,
  });

export function useJoin(code: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nickname: string) => api(`/play/${code}/join`, joinResponseSchema, { body: { nickname } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.playState(code) }),
  });
}

export const useAnswer = (code: string) =>
  useMutation({
    mutationFn: (body: AnswerBody) => api(`/play/${code}/answer`, answerResponseSchema, { body }),
  });

/** After the reveal: move on to the next question (returns the new state). */
export const useNext = (code: string) =>
  useMutation({
    mutationFn: () => api(`/play/${code}/next`, playStateSchema, { method: "POST" }),
  });

export const useLeaderboard = (code: string, enabled = true) =>
  useQuery({
    queryKey: keys.leaderboard(code),
    queryFn: ({ signal }) => api(`/play/${code}/leaderboard`, leaderboardResponseSchema, { signal }),
    refetchInterval: LEADERBOARD_POLL_MS,
    enabled,
  });

/* ---------- admin console ---------- */

const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const useAdminStats = () =>
  useQuery({ queryKey: [...keys.admin, "stats"], queryFn: ({ signal }) => api("/admin/stats", adminStatsSchema, { signal }) });

export const useAdminUsers = (params: { q?: string; role?: string; status?: string; page?: number }) =>
  useQuery({
    queryKey: [...keys.admin, "users", params],
    queryFn: ({ signal }) => api(`/admin/users${qs(params)}`, adminUserListSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export const useAdminUser = (id: string) =>
  useQuery({
    queryKey: [...keys.admin, "user", id],
    queryFn: ({ signal }) => api(`/admin/users/${id}`, adminUserDetailSchema, { signal }),
  });

export function useAdminUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminUpdateUserBody) => api(`/admin/users/${id}`, adminUserSchema, { method: "PATCH", body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.admin }),
  });
}

export const useAdminSendReset = (id: string) =>
  useMutation({ mutationFn: () => api(`/admin/users/${id}/send-reset`, noContent, { method: "POST" }) });

export function useAdminCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserBody) => api("/admin/users", authResponseSchema, { body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.admin }),
  });
}

export const useAdminQuizzes = (params: { q?: string; status?: string; ownerId?: string; page?: number }) =>
  useQuery({
    queryKey: [...keys.admin, "quizzes", params],
    queryFn: ({ signal }) => api(`/admin/quizzes${qs(params)}`, adminQuizListSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export function useAdminUpdateQuiz() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: AdminUpdateQuizBody & { id: string }) =>
      api(`/admin/quizzes/${id}`, quizSummarySchema, { method: "PATCH", body }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: keys.admin });
      qc.invalidateQueries({ queryKey: keys.quizzes });
      qc.invalidateQueries({ queryKey: keys.quiz(v.id) });
    },
  });
}

export const useActivity = (params: { type?: string; actorId?: string; page?: number }) =>
  useQuery({
    queryKey: [...keys.admin, "activity", params],
    queryFn: ({ signal }) => api(`/admin/activity${qs(params)}`, activityListSchema, { signal }),
    placeholderData: (prev) => prev,
  });

export const useSiteSettings = () =>
  useQuery({ queryKey: [...keys.admin, "settings"], queryFn: ({ signal }) => api("/admin/settings", siteSettingsSchema, { signal }) });

export function useSaveSiteSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<SiteSettings>) => api("/admin/settings", siteSettingsSchema, { method: "PATCH", body }),
    onSuccess: (d) => {
      qc.setQueryData([...keys.admin, "settings"], d);
      qc.invalidateQueries({ queryKey: keys.authConfig });
    },
  });
}
