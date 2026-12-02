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
export type UserStatus = z.infer<typeof s.userStatusSchema>;
export type AuthConfig = z.infer<typeof s.authConfigSchema>;
export type SignupBody = z.input<typeof s.signupBodySchema>;
export type SignupResponse = z.infer<typeof s.signupResponseSchema>;
export type ResetPasswordBody = z.infer<typeof s.resetPasswordBodySchema>;
export type UpdateMeBody = z.infer<typeof s.updateMeBodySchema>;

export type QuizStatus = z.infer<typeof s.quizStatusSchema>;
export type NewQuestion = z.input<typeof s.newQuestionSchema>;
export type CreateQuizBody = z.input<typeof s.createQuizBodySchema>;
export type CreateQuizResponse = z.infer<typeof s.createQuizResponseSchema>;
export type QuizSummary = z.infer<typeof s.quizSummarySchema>;
export type QuizDetail = z.infer<typeof s.quizDetailSchema>;
export type UpdateQuizBody = z.infer<typeof s.updateQuizBodySchema>;
export type DraftQuestion = z.input<typeof s.draftQuestionSchema>;
export type QuizContentBody = z.input<typeof s.quizContentBodySchema>;
export type QuizResults = z.infer<typeof s.quizResultsSchema>;

export type PublicQuiz = z.infer<typeof s.publicQuizSchema>;
export type JoinBody = z.input<typeof s.joinBodySchema>;
export type JoinResponse = z.infer<typeof s.joinResponseSchema>;
export type PlayQuestion = z.infer<typeof s.playQuestionSchema>;
export type PlayState = z.infer<typeof s.playStateSchema>;
export type AnswerBody = z.infer<typeof s.answerBodySchema>;
export type AnswerResponse = z.infer<typeof s.answerResponseSchema>;
export type LeaderboardResponse = z.infer<typeof s.leaderboardResponseSchema>;

export type AdminStats = z.infer<typeof s.adminStatsSchema>;
export type AdminUser = z.infer<typeof s.adminUserSchema>;
export type AdminUserList = z.infer<typeof s.adminUserListSchema>;
export type AdminUserDetail = z.infer<typeof s.adminUserDetailSchema>;
export type AdminUpdateUserBody = z.infer<typeof s.adminUpdateUserBodySchema>;
export type AdminQuiz = z.infer<typeof s.adminQuizSchema>;
export type AdminQuizList = z.infer<typeof s.adminQuizListSchema>;
export type AdminUpdateQuizBody = z.infer<typeof s.adminUpdateQuizBodySchema>;
export type ActivityEntry = z.infer<typeof s.activityEntrySchema>;
export type ActivityList = z.infer<typeof s.activityListSchema>;
export type SiteSettings = z.infer<typeof s.siteSettingsSchema>;
