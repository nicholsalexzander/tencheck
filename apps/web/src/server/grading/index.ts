import { StubGradingProvider } from "./stub";
import { HybridGradingProvider } from "./hybrid";
import { selectGradingProvider, type GradingProvider } from "./provider";

export type { GradeInput, GradeOutput, GradingProvider } from "./provider";
export {
  selectGradingProvider,
  isDemoStubAllowed,
  GradingUnavailableError,
} from "./provider";
export { StubGradingProvider } from "./stub";
export { HybridGradingProvider } from "./hybrid";

export function getGradingProvider(): GradingProvider {
  return selectGradingProvider() === "hybrid"
    ? new HybridGradingProvider()
    : new StubGradingProvider();
}
