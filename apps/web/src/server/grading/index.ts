import { StubGradingProvider } from "./stub";
import { HybridGradingProvider } from "./hybrid";
import { selectGradingProvider, warnDemoStubInProduction, type GradingProvider } from "./provider";

export type { GradeInput, GradeOutput, GradingProvider } from "./provider";
export {
  selectGradingProvider,
  isDemoStubAllowed,
  warnDemoStubInProduction,
  GradingUnavailableError,
  GradingBusyError,
  type GeminiUpstreamInfo,
} from "./provider";
export { StubGradingProvider } from "./stub";
export { HybridGradingProvider } from "./hybrid";

export function getGradingProvider(): GradingProvider {
  warnDemoStubInProduction();
  return selectGradingProvider() === "hybrid"
    ? new HybridGradingProvider()
    : new StubGradingProvider();
}
