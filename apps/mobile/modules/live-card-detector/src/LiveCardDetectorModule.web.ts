import { NativeModule, registerWebModule } from "expo";

import type { NativeAvailability } from "./LiveCardDetector.types";

class LiveCardDetectorModule extends NativeModule {
  getAvailability(): NativeAvailability {
    return { available: false, platform: "web", reason: "unsupported_platform" };
  }
}

export default registerWebModule(LiveCardDetectorModule, "LiveCardDetectorModule");
