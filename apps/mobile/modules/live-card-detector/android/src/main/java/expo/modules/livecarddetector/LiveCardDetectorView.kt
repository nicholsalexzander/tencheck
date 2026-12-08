package expo.modules.livecarddetector

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.Size
import android.widget.FrameLayout
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.Promise
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * CameraX preview + ImageAnalysis + ImageCapture.
 *
 * Detection runs on video frames only. `takePicture` saves the full-resolution
 * uncropped JPEG from ImageCapture (no deskew, no warp, no crop). Corners are
 * a hint; the grade still comes from the server measuring that original still.
 */
class LiveCardDetectorView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onObservations by EventDispatcher()
  private val onError by EventDispatcher()
  private val mainHandler = Handler(Looper.getMainLooper())

  private val previewView = PreviewView(context).apply {
    scaleType = PreviewView.ScaleType.FIT_CENTER
    layoutParams = FrameLayout.LayoutParams(
      FrameLayout.LayoutParams.MATCH_PARENT,
      FrameLayout.LayoutParams.MATCH_PARENT,
    )
    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    setBackgroundColor(Color.BLACK)
  }

  private var cameraExecutor: ExecutorService? = null
  private var cameraProvider: ProcessCameraProvider? = null
  private var imageCapture: ImageCapture? = null
  private var enabled = false
  private var bound = false
  private var capturing = false

  init {
    setBackgroundColor(Color.BLACK)
    clipToPadding = true
    clipChildren = true
    addView(previewView)
  }

  fun setLiveEnabled(value: Boolean) {
    enabled = value
    if (isAttachedToWindow) {
      if (value) startCamera() else stopCamera()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (enabled) previewView.post { startCamera() }
  }

  override fun onDetachedFromWindow() {
    stopCamera()
    super.onDetachedFromWindow()
  }

  /** Full-resolution JPEG. Never crop, deskew, or warp. Corner hints are not attached here. */
  fun takePicture(promise: Promise) {
    val capture = imageCapture
    if (!enabled || !bound || capture == null) {
      promise.reject(LiveCardDetectorUnavailableException())
      return
    }
    if (capturing) {
      promise.reject("ERR_BUSY", "Capture already in progress", null)
      return
    }
    capturing = true
    val photoFile = File(context.cacheDir, "live-card-${System.currentTimeMillis()}.jpg")
    val output = ImageCapture.OutputFileOptions.Builder(photoFile).build()
    val executor = cameraExecutor ?: ContextCompat.getMainExecutor(context)
    capture.takePicture(
      output,
      executor,
      object : ImageCapture.OnImageSavedCallback {
        override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
          capturing = false
          val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
          BitmapFactory.decodeFile(photoFile.absolutePath, bounds)
          val uri = outputFileResults.savedUri ?: Uri.fromFile(photoFile)
          promise.resolve(
            mapOf(
              "uri" to uri.toString(),
              "width" to bounds.outWidth,
              "height" to bounds.outHeight,
            ),
          )
        }

        override fun onError(exception: ImageCaptureException) {
          capturing = false
          promise.reject("ERR_CAPTURE", exception.message, exception)
        }
      },
    )
  }

  private fun emitObservations(observations: List<Map<String, Any>>) {
    mainHandler.post {
      onObservations(mapOf("observations" to observations))
    }
  }

  private fun emitError(message: String) {
    mainHandler.post {
      onError(mapOf("message" to message))
    }
  }

  private fun startCamera() {
    if (!enabled || bound) return
    val activity = appContext.currentActivity ?: return
    val owner = activity as? LifecycleOwner ?: return
    if (ContextCompat.checkSelfPermission(activity, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      Log.w(TAG, "CAMERA permission not granted; live detector idle")
      emitError("CAMERA permission not granted")
      return
    }
    val executor = cameraExecutor ?: Executors.newSingleThreadExecutor { runnable ->
      Thread(runnable, "live-card-detector").apply { isDaemon = true }
    }
    cameraExecutor = executor
    val future = ProcessCameraProvider.getInstance(activity)
    future.addListener(
      {
        try {
          if (!isAttachedToWindow || !enabled) return@addListener
          val provider = future.get()
          cameraProvider = provider
          bindUseCases(provider, owner, executor)
        } catch (t: Throwable) {
          Log.w(TAG, "Camera bind failed: ${t.message}")
          emitError(t.message ?: "Camera bind failed")
        }
      },
      ContextCompat.getMainExecutor(activity),
    )
  }

  private fun bindUseCases(
    provider: ProcessCameraProvider,
    owner: LifecycleOwner,
    executor: ExecutorService,
  ) {
    val preview = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
    val analysis = ImageAnalysis.Builder()
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .setResolutionSelector(
        ResolutionSelector.Builder()
          .setResolutionStrategy(
            ResolutionStrategy(
              Size(640, 480),
              ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
            ),
          )
          .build(),
      )
      .build()
      .also { it.setAnalyzer(executor, CardFrameAnalyzer { emitObservations(it) }) }
    val capture = ImageCapture.Builder()
      .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
      .setJpegQuality(100)
      .build()
    imageCapture = capture
    try {
      provider.unbindAll()
      provider.bindToLifecycle(owner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis, capture)
      bound = true
    } catch (t: Throwable) {
      Log.w(TAG, "Use-case bind failed: ${t.message}")
      bound = false
      imageCapture = null
      emitError(t.message ?: "Use-case bind failed")
    }
  }

  private fun stopCamera() {
    bound = false
    imageCapture = null
    try {
      cameraProvider?.unbindAll()
    } catch (_: Throwable) {
    }
    cameraExecutor?.shutdown()
    cameraExecutor = null
  }

  companion object {
    private const val TAG = "LiveCardDetector"
  }
}
