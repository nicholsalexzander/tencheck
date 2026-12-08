import AVFoundation
import Darwin
import ExpoModulesCore
import UIKit
import Vision

/**
 * Live preview + Vision rectangle detection.
 *
 * Photo capture uses AVCapturePhotoOutput at full Photo size. Detection runs on
 * video frames only. The still is never cropped, deskewed, or warped here.
 *
 * videoZoomFactor crops the field of view (the card fills the frame at the lens
 * minimum focus distance). maxPhotoDimensions still requests the format's largest
 * still. At 2× the unique sensor crop is ~½ in each axis; AVFoundation typically
 * still emits maxPhotoDimensions (12MP upsampled, 48MP native 4032×3024).
 */
final class LiveCardDetectorView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate {
  let onObservations = EventDispatcher()
  let onError = EventDispatcher()
  let onLog = EventDispatcher()

  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "tencheck.live-card-detector.session")
  private let visionQueue = DispatchQueue(label: "tencheck.live-card-detector.vision")
  private let photoOutput = AVCapturePhotoOutput()
  private let videoOutput = AVCaptureVideoDataOutput()
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private var enabled = false
  private var sessionConfigured = false
  private var lastVisionTime: CFTimeInterval = 0
  private var cameraDevice: AVCaptureDevice?
  private let captureSlot = CaptureSlot()
  private var observers: [NSObjectProtocol] = []

  private let captureTimeout: TimeInterval = 12
  /// Grading Lead cap. One named constant so a later change is a one-line edit.
  private let MAX_FINDER_ZOOM: Double = 2.5

  private let rectangleRequest: VNDetectRectanglesRequest = {
    let request = VNDetectRectanglesRequest()
    // Vision aspect is shorter/longer. Cards ~0.71, slabs ~0.61, toploaders ~0.75.
    request.minimumAspectRatio = 0.55
    request.maximumAspectRatio = 0.85
    request.minimumSize = 0.08
    request.quadratureTolerance = 22
    request.minimumConfidence = 0.25
    request.maximumObservations = 4
    return request
  }()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    isOpaque = true
    previewLayer.session = session
    previewLayer.videoGravity = .resizeAspect
    previewLayer.backgroundColor = UIColor.black.cgColor
    layer.insertSublayer(previewLayer, at: 0)

    let center = NotificationCenter.default
    observers.append(center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.syncSession()
    })
    observers.append(center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      self?.stopSession()
    })
  }

  deinit {
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    let slot = captureSlot
    let captureSession = session
    sessionQueue.async {
      if let pending = slot.pending {
        slot.pending = nil
        pending.continuation.resume(throwing: DetectorError.viewUnmounted)
      }
      if captureSession.isRunning {
        captureSession.stopRunning()
      }
    }
  }

  override func willMove(toSuperview newSuperview: UIView?) {
    super.willMove(toSuperview: newSuperview)
    if newSuperview == nil {
      rejectPendingOnSessionQueue(.viewUnmounted)
    }
  }

  override func removeFromSuperview() {
    rejectPendingOnSessionQueue(.viewUnmounted)
    super.removeFromSuperview()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewLayer.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      rejectPendingOnSessionQueue(.viewUnmounted)
    }
    syncSession()
  }

  func setEnabled(_ next: Bool) {
    enabled = next
    syncSession()
  }

  /// Full-resolution JPEG. Never crop, deskew, or warp. Corner hints are not attached here.
  func takePicture() async throws -> [String: Any] {
    try await withCheckedThrowingContinuation { continuation in
      sessionQueue.async {
        if self.captureSlot.pending != nil {
          continuation.resume(throwing: DetectorError.busy)
          return
        }
        if !self.session.isRunning {
          continuation.resume(throwing: DetectorError.sessionNotRunning)
          return
        }
        guard let connection = self.photoOutput.connection(with: .video) else {
          continuation.resume(throwing: DetectorError.unavailable)
          return
        }
        guard connection.isEnabled, connection.isActive else {
          continuation.resume(throwing: DetectorError.connectionInactive)
          return
        }
        let settings = self.makePhotoSettings()
        let uniqueID = settings.uniqueID
        self.captureSlot.pending = PendingCapture(uniqueID: uniqueID, continuation: continuation)
        self.photoOutput.capturePhoto(with: settings, delegate: self)
        self.sessionQueue.asyncAfter(deadline: .now() + self.captureTimeout) { [weak self] in
          guard let self else { return }
          guard let pending = self.captureSlot.pending, pending.uniqueID == uniqueID else { return }
          self.captureSlot.pending = nil
          pending.continuation.resume(throwing: DetectorError.timeout)
        }
      }
    }
  }

  private func syncSession() {
    // Do not read UIApplication.shared.applicationState off the main thread.
    // willResignActive already stops the session when the app backgrounds.
    let shouldRun = enabled && window != nil
    if shouldRun {
      startSession()
    } else {
      stopSession()
    }
  }

  private func startSession() {
    sessionQueue.async {
      self.configureSessionIfNeeded()
      guard self.sessionConfigured, !self.session.isRunning else { return }
      self.session.startRunning()
      // commitConfiguration applies the .photo format and can reset zoom /
      // activeFormat; set photo dimensions and focus on the live format.
      if let device = self.cameraDevice {
        self.applyMaxPhotoDimensions(device)
        self.configureFocus(device)
      }
    }
  }

  private func stopSession() {
    sessionQueue.async {
      if self.session.isRunning {
        self.session.stopRunning()
      }
    }
  }

  private func configureSessionIfNeeded() {
    guard !sessionConfigured else { return }
    let permission = AVCaptureDevice.authorizationStatus(for: .video)
    if permission == .notDetermined {
      AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
        guard let self else { return }
        if granted {
          self.sessionQueue.async { self.configureSessionIfNeeded(); self.syncAfterPermission() }
        } else {
          self.emitError("Camera permission denied")
        }
      }
      return
    }
    if permission != .authorized {
      emitError("Camera permission denied")
      return
    }

    session.beginConfiguration()
    session.sessionPreset = .photo

    guard let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) else {
      session.commitConfiguration()
      emitError("No back camera")
      return
    }
    cameraDevice = device
    do {
      let input = try AVCaptureDeviceInput(device: device)
      if session.canAddInput(input) {
        session.addInput(input)
      }
    } catch {
      session.commitConfiguration()
      emitError("Could not open the camera")
      return
    }

    videoOutput.alwaysDiscardsLateVideoFrames = true
    videoOutput.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
    videoOutput.setSampleBufferDelegate(self, queue: visionQueue)
    if session.canAddOutput(videoOutput) {
      session.addOutput(videoOutput)
    }
    if session.canAddOutput(photoOutput) {
      session.addOutput(photoOutput)
      photoOutput.isLivePhotoCaptureEnabled = false
      // Build 20 crash: settings asked for .quality while the output max was the default
      // .balanced, so capturePhoto raised NSInvalidArgumentException (uncatchable from Swift/JS).
      photoOutput.maxPhotoQualityPrioritization = .quality
    }

    if let connection = videoOutput.connection(with: .video), connection.isVideoOrientationSupported {
      connection.videoOrientation = .portrait
    }
    if let connection = photoOutput.connection(with: .video), connection.isVideoOrientationSupported {
      connection.videoOrientation = .portrait
    }
    if let connection = previewLayer.connection, connection.isVideoOrientationSupported {
      connection.videoOrientation = .portrait
    }
    disableMirroring(videoOutput.connection(with: .video))
    disableMirroring(photoOutput.connection(with: .video))
    disableMirroring(previewLayer.connection)

    session.commitConfiguration()
    sessionConfigured = true
  }

  /// Request the live format's largest still. Must run after startRunning so
  /// activeFormat is the committed .photo format (same stale-format class as build 20).
  private func applyMaxPhotoDimensions(_ device: AVCaptureDevice) {
    if #available(iOS 16.0, *) {
      let largest = device.activeFormat.supportedMaxPhotoDimensions.max { a, b in
        Int(a.width) * Int(a.height) < Int(b.width) * Int(b.height)
      }
      if let largest {
        photoOutput.maxPhotoDimensions = largest
      }
    }
  }

  /// Near-subject focus for a card. Zoom keeps the card at the 60% bar while the phone stays
  /// at or beyond the lens minimum focus distance (WWDC21 10047 / AVCamBarcode pattern).
  private func configureFocus(_ device: AVCaptureDevice) {
    let minFocusMm = Double(device.minimumFocusDistance)
    var computed = 1.0
    var clamped = 1.0
    do {
      try device.lockForConfiguration()
      defer { device.unlockForConfiguration() }
      if device.isFocusModeSupported(.continuousAutoFocus) { device.focusMode = .continuousAutoFocus }
      if device.isAutoFocusRangeRestrictionSupported { device.autoFocusRangeRestriction = .near }
      if device.isFocusPointOfInterestSupported { device.focusPointOfInterest = CGPoint(x: 0.5, y: 0.5) }
      if device.isSmoothAutoFocusSupported { device.isSmoothAutoFocusEnabled = false }
      if minFocusMm > 0 {
        // Card long side 88.9mm at 70% of the frame's long side, +15% distance margin.
        let fovLong = Double(device.activeFormat.videoFieldOfView) * Double.pi / 180
        let halfTan = tan(fovLong / 2)
        if halfTan > 0 {
          let distForTarget = (88.9 / 0.70) / 2 / halfTan
          computed = (minFocusMm * 1.15) / distForTarget
          clamped = min(max(1.0, computed), min(MAX_FINDER_ZOOM, Double(device.activeFormat.videoMaxZoomFactor)))
          device.videoZoomFactor = CGFloat(clamped)
        }
      }
    } catch {
      // Focus tuning is best effort; capture still works with defaults.
    }
    logFocus(
      device,
      minFocusMm: minFocusMm,
      computedZoom: computed,
      clampedZoom: clamped
    )
  }

  /// Release + Debug. Same JSON console.info path as capture_photo_size (no PII).
  private func logFocus(
    _ device: AVCaptureDevice,
    minFocusMm: Double,
    computedZoom: Double,
    clampedZoom: Double
  ) {
    let payload: [String: Any] = [
      "event": "live_card_detector_focus",
      "lens": "builtInWideAngleCamera",
      "model": hardwareModel(),
      "min_focus_distance_mm": minFocusMm,
      "computed_zoom": computedZoom,
      "clamped_zoom": clampedZoom,
      "video_zoom_factor": Double(device.videoZoomFactor)
    ]
    if JSONSerialization.isValidJSONObject(payload),
       let data = try? JSONSerialization.data(withJSONObject: payload),
       let line = String(data: data, encoding: .utf8) {
      NSLog("%@", line)
    }
    DispatchQueue.main.async { [weak self] in
      self?.onLog(payload)
    }
  }

  /// Hardware identifier (e.g. iPhone14,5). Avoids the user-assigned phone name.
  private func hardwareModel() -> String {
    var info = utsname()
    uname(&info)
    return withUnsafeBytes(of: &info.machine) { raw in
      guard let base = raw.baseAddress else { return "unknown" }
      return String(cString: base.assumingMemoryBound(to: CChar.self))
    }
  }

  private func rejectPendingOnSessionQueue(_ error: DetectorError) {
    sessionQueue.async { [weak self] in
      self?.failPendingCapture(error)
    }
  }

  /// Session-queue only.
  private func failPendingCapture(_ error: DetectorError) {
    guard let pending = captureSlot.pending else { return }
    captureSlot.pending = nil
    pending.continuation.resume(throwing: error)
  }

  private func disableMirroring(_ connection: AVCaptureConnection?) {
    guard let connection, connection.isVideoMirroringSupported else { return }
    connection.automaticallyAdjustsVideoMirroring = false
    connection.isVideoMirrored = false
  }

  private func syncAfterPermission() {
    DispatchQueue.main.async { self.syncSession() }
  }

  private func makePhotoSettings() -> AVCapturePhotoSettings {
    let settings: AVCapturePhotoSettings
    if photoOutput.availablePhotoCodecTypes.contains(.jpeg) {
      settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
    } else {
      settings = AVCapturePhotoSettings()
    }
    if photoOutput.supportedFlashModes.contains(.off) {
      settings.flashMode = .off
    }
    if #available(iOS 16.0, *) {
      settings.maxPhotoDimensions = photoOutput.maxPhotoDimensions
    }
    // Never exceed the output's max, or capturePhoto throws an ObjC exception.
    let maxQ = photoOutput.maxPhotoQualityPrioritization
    settings.photoQualityPrioritization = maxQ.rawValue >= AVCapturePhotoOutput.QualityPrioritization.quality.rawValue ? .quality : maxQ
    return settings
  }

  func captureOutput(
    _ output: AVCaptureOutput,
    didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    if captureSlot.pending != nil { return }
    let now = CACurrentMediaTime()
    if now - lastVisionTime < 1.0 / 12.0 { return }
    lastVisionTime = now

    // If the connection already rotated the buffer to portrait, pass .up.
    // Passing .right as well double-rotates the outline vs the preview.
    let visionOrientation: CGImagePropertyOrientation =
      connection.videoOrientation == .portrait ? .up : .right
    let handler = VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: visionOrientation, options: [:])
    do {
      try handler.perform([rectangleRequest])
    } catch {
      return
    }
    let observations = (rectangleRequest.results ?? []).map { obs in
      observationPayload(obs)
    }
    DispatchQueue.main.async { [weak self] in
      self?.onObservations(["observations": observations])
    }
  }

  func photoOutput(
    _ output: AVCapturePhotoOutput,
    didFinishProcessingPhoto photo: AVCapturePhoto,
    error: Error?
  ) {
    sessionQueue.async { [weak self] in
      guard let self else { return }
      let uniqueID = photo.resolvedSettings.uniqueID
      guard let pending = self.captureSlot.pending, pending.uniqueID == uniqueID else { return }
      self.captureSlot.pending = nil
      if let error {
        pending.continuation.resume(throwing: error)
        return
      }
      guard let data = photo.fileDataRepresentation(), !data.isEmpty else {
        pending.continuation.resume(throwing: DetectorError.noPhoto)
        return
      }
      let dimensions = photo.resolvedSettings.photoDimensions
      let url = FileManager.default.temporaryDirectory.appendingPathComponent("tencheck-card-\(UUID().uuidString).jpg")
      do {
        try data.write(to: url, options: .atomic)
      } catch {
        pending.continuation.resume(throwing: error)
        return
      }
      pending.continuation.resume(returning: [
        "uri": url.absoluteString,
        "width": Int(dimensions.width),
        "height": Int(dimensions.height)
      ])
    }
  }

  private func observationPayload(_ obs: VNRectangleObservation) -> [String: Any] {
    [
      "confidence": Double(obs.confidence),
      "corners": [
        "topLeft": imagePoint(obs.topLeft),
        "topRight": imagePoint(obs.topRight),
        "bottomRight": imagePoint(obs.bottomRight),
        "bottomLeft": imagePoint(obs.bottomLeft)
      ]
    ]
  }

  /// Vision uses lower-left origin. Contract is top-left origin, 0–1, full image.
  private func imagePoint(_ p: CGPoint) -> [String: Double] {
    ["x": Double(p.x), "y": Double(1 - p.y)]
  }

  private func emitError(_ message: String) {
    DispatchQueue.main.async { [weak self] in
      self?.onError(["message": message])
    }
  }
}

private struct PendingCapture {
  let uniqueID: Int64
  let continuation: CheckedContinuation<[String: Any], Error>
}

private final class CaptureSlot {
  var pending: PendingCapture?
}

private enum DetectorError: LocalizedError {
  case unavailable
  case sessionNotRunning
  case connectionInactive
  case busy
  case noPhoto
  case timeout
  case viewUnmounted

  var errorDescription: String? {
    switch self {
    case .unavailable: return "SESSION_UNAVAILABLE: Live card detector is unavailable"
    case .sessionNotRunning: return "SESSION_NOT_RUNNING: AVCapture session is not running"
    case .connectionInactive: return "CONNECTION_INACTIVE: Photo connection is not active"
    case .busy: return "CAPTURE_BUSY: Capture already in progress"
    case .noPhoto: return "NO_PHOTO: Camera did not return a photo"
    case .timeout: return "CAPTURE_TIMEOUT: Photo capture timed out"
    case .viewUnmounted: return "VIEW_UNMOUNTED: Live card detector was removed during capture"
    }
  }
}
