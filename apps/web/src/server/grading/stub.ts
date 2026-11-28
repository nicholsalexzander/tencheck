import { gradeWithStub } from "@tencheck/shared";
import type { GradeInput, GradeOutput, GradingProvider } from "./provider";

export class StubGradingProvider implements GradingProvider {
  readonly id = "stub" as const;

  async grade(input: GradeInput): Promise<GradeOutput> {
    return gradeWithStub({
      front: input.front,
      back: input.back,
      cardCategory: input.cardCategory,
      cardName: input.cardName,
      grader: input.grader,
    });
  }
}
