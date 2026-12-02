import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  answerResponseSchema,
  authResponseSchema,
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
  type AnswerBody,
  type ChangePasswordBody,
  type CreateQuizBody,
  type LoginBody,
  type UpdateQuizBody,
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
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LoginBody) => api("/auth/login", authResponseSchema, { body }),
    onSuccess: (data) => qc.setQueryData(keys.me, data.user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/auth/logout", noContent, { method: "POST" }),
    onSuccess: () => {
      qc.setQueryData(keys.me, null);
      qc.removeQueries({ queryKey: keys.quizzes });
    },
  });
}

export const useChangePassword = () =>
  useMutation({
    mutationFn: (body: ChangePasswordBody) => api("/auth/password", noContent, { body }),
  });

export const useQuizzes = (enabled = true, archived = false) =>
  useQuery({
    queryKey: [...keys.quizzes, archived ? "archived" : "active"],
    queryFn: ({ signal }) => api(`/quizzes${archived ? "?archived=1" : ""}`, quizListResponseSchema, { signal }),
    enabled,
  });

export const useQuiz = (id: string) =>
  useQuery({ queryKey: keys.quiz(id), queryFn: ({ signal }) => api(`/quizzes/${id}`, quizDetailSchema, { signal }) });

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
