import { StubGradingProvider } from "./stub";
import { VisionGradingProvider } from "./vision";
import { selectGradingProvider, type GradingProvider } from "./provider";

export type { GradeInput, GradeOutput, GradingProvider } from "./provider";
export { selectGradingProvider } from "./provider";
export { StubGradingProvider } from "./stub";
export { VisionGradingProvider } from "./vision";

export function getGradingProvider(): GradingProvider {
  return selectGradingProvider() === "vision"
    ? new VisionGradingProvider()
    : new StubGradingProvider();
}
