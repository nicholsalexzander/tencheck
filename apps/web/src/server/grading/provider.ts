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
};

export interface GradingProvider {
  readonly id: "stub" | "vision";
  grade(input: GradeInput): Promise<GradeOutput>;
}

export function selectGradingProvider(): "stub" | "vision" {
  const explicit = process.env.GRADING_PROVIDER?.trim().toLowerCase();
  if (explicit === "vision") return "vision";
  if (explicit === "stub") return "stub";
  if (process.env.TENCHECK_VISION_API_KEY || process.env.OPENAI_API_KEY) {
    return "vision";
  }
  return "stub";
}
