import type { GradeEstimate, GraderId } from "@tencheck/shared";

export type GradeInput = {
  front: Buffer;
  back: Buffer | null;
  cardCategory: string | null;
  cardName: string;
  grader?: GraderId;
};

export type GradeOutput = {
  estimate: GradeEstimate;
  modelVersion: string;
  costUsd: number;
  promptTokens?: number;
  completionTokens?: number;
};

export interface GradingProvider {
  readonly id: "stub" | "hybrid";
  grade(input: GradeInput): Promise<GradeOutput>;
}

export function selectGradingProvider(): "stub" | "hybrid" {
  const explicit = process.env.GRADING_PROVIDER?.trim().toLowerCase();
  if (explicit === "hybrid") return "hybrid";
  if (explicit === "stub") return "stub";
  if (process.env.GEMINI_API_KEY?.trim()) return "hybrid";
  return "stub";
}
