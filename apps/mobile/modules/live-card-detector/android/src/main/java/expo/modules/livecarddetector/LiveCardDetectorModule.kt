package expo.modules.livecarddetector

import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class LiveCardDetectorUnavailableException :
  CodedException("Live card detector is unavailable on Android")

class LiveCardDetectorModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LiveCardDetector")

    Function("getAvailability") {
      mapOf(
        "available" to true,
        "platform" to "android",
      )
    }

    View(LiveCardDetectorView::class) {
      Events("onObservations", "onError")

      Prop("enabled") { view: LiveCardDetectorView, enabled: Boolean ->
        view.setLiveEnabled(enabled)
      }

      AsyncFunction("takePicture") { view: LiveCardDetectorView, promise: Promise ->
        view.takePicture(promise)
      }
    }
  }
}
