package expo.modules.livecarddetector

import android.content.Context
import android.graphics.Color
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView

/**
 * Android stub. A parallel PR will satisfy the same JS interface in
 * `lib/card-detector/types.ts`. Until then this view is a black surface
 * and `getAvailability()` reports unavailable.
 */
class LiveCardDetectorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onObservations by EventDispatcher()
  private val onError by EventDispatcher()

  var enabled: Boolean = false

  init {
    setBackgroundColor(Color.BLACK)
  }
}
