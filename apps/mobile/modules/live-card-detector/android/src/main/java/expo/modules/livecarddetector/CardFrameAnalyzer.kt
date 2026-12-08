package expo.modules.livecarddetector

import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy

/**
 * CameraX analyzer. Video frames only — never writes a still, crop, or warp.
 * `takePicture` on the view uses a separate ImageCapture use case.
 */
class CardFrameAnalyzer(
  private val emit: (List<Map<String, Any>>) -> Unit,
) : ImageAnalysis.Analyzer {
  private val detector = CardQuadDetector()

  override fun analyze(image: ImageProxy) {
    try {
      emit(detector.detect(image).map { it.toObservationMap() })
    } catch (_: Throwable) {
      emit(emptyList())
    } finally {
      image.close()
    }
  }
}
