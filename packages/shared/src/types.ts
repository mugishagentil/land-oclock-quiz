import type { z } from "zod";
import type * as s from "./schemas.js";

export type ErrorCode = z.infer<typeof s.errorCodeSchema>;
export type ApiError = z.infer<typeof s.apiErrorSchema>;
export type HealthResponse = z.infer<typeof s.healthResponseSchema>;

export type Role = z.infer<typeof s.roleSchema>;
export type User = z.infer<typeof s.userSchema>;
export type LoginBody = z.infer<typeof s.loginBodySchema>;
export type AuthResponse = z.infer<typeof s.authResponseSchema>;
export type ChangePasswordBody = z.infer<typeof s.changePasswordBodySchema>;
export type CreateUserBody = z.input<typeof s.createUserBodySchema>;

export type QuizStatus = z.infer<typeof s.quizStatusSchema>;
export type NewQuestion = z.input<typeof s.newQuestionSchema>;
export type CreateQuizBody = z.input<typeof s.createQuizBodySchema>;
export type CreateQuizResponse = z.infer<typeof s.createQuizResponseSchema>;
export type QuizSummary = z.infer<typeof s.quizSummarySchema>;
export type QuizDetail = z.infer<typeof s.quizDetailSchema>;
export type UpdateQuizBody = z.infer<typeof s.updateQuizBodySchema>;
export type QuizResults = z.infer<typeof s.quizResultsSchema>;

export type PublicQuiz = z.infer<typeof s.publicQuizSchema>;
export type JoinBody = z.input<typeof s.joinBodySchema>;
export type JoinResponse = z.infer<typeof s.joinResponseSchema>;
export type PlayQuestion = z.infer<typeof s.playQuestionSchema>;
export type PlayState = z.infer<typeof s.playStateSchema>;
export type AnswerBody = z.infer<typeof s.answerBodySchema>;
export type AnswerResponse = z.infer<typeof s.answerResponseSchema>;
export type LeaderboardResponse = z.infer<typeof s.leaderboardResponseSchema>;
