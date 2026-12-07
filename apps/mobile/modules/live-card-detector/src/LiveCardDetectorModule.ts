import { NativeModule, requireOptionalNativeModule } from "expo";

import type { NativeAvailability } from "./LiveCardDetector.types";

declare class LiveCardDetectorModuleType extends NativeModule {
  getAvailability(): NativeAvailability;
}

const native = requireOptionalNativeModule<LiveCardDetectorModuleType>("LiveCardDetector");

export default native;
