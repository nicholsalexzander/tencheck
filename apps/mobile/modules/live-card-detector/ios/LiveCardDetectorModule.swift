import ExpoModulesCore

public class LiveCardDetectorModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LiveCardDetector")

    Function("getAvailability") { () -> [String: Any] in
      [
        "available": true,
        "platform": "ios"
      ]
    }

    View(LiveCardDetectorView.self) {
      Events("onObservations", "onError", "onLog")

      Prop("enabled") { (view: LiveCardDetectorView, enabled: Bool) in
        view.setEnabled(enabled)
      }

      AsyncFunction("takePicture") { (view: LiveCardDetectorView) -> [String: Any] in
        return try await view.takePicture()
      }
    }
  }
}
