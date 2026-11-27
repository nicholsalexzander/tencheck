import { z } from "zod";

export const FEEDBACK_CATEGORIES = ["bug", "idea", "grading_wrong", "other"] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_PLATFORMS = ["web", "ios", "android"] as const;
export type FeedbackPlatform = (typeof FEEDBACK_PLATFORMS)[number];

export const FEEDBACK_RATE_LIMIT = 5;
export const FEEDBACK_RATE_WINDOW_MS = 60 * 60 * 1000;

export const feedbackInputSchema = z.object({
  message: z.string().trim().min(1, "message is required").max(4000),
  category: z.enum(FEEDBACK_CATEGORIES).optional().nullable(),
  scan_id: z.string().trim().min(1).max(80).optional().nullable(),
  app_version: z.string().trim().min(1).max(40),
  platform: z.enum(FEEDBACK_PLATFORMS),
});

export type FeedbackInput = z.infer<typeof feedbackInputSchema>;
