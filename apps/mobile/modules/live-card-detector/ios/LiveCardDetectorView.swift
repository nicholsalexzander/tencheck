import AVFoundation
import ExpoModulesCore
import UIKit
import Vision

/**
 * Live preview + Vision rectangle detection.
 *
 * Photo capture uses AVCapturePhotoOutput at full Photo size. Detection runs on
 * video frames only. The still is never cropped, deskewed, or warped here.
 */
final class LiveCardDetectorView: ExpoView, AVCaptureVideoDataOutputSampleBufferDelegate, AVCapturePhotoCaptureDelegate {
  let onObservations = EventDispatcher()
  let onError = EventDispatcher()

  private let session = AVCaptureSession()
  private let sessionQueue = DispatchQueue(label: "tencheck.live-card-detector.session")
  private let visionQueue = DispatchQueue(label: "tencheck.live-card-detector.vision")
  private let photoOutput = AVCapturePhotoOutput()
  private let videoOutput = AVCaptureVideoDataOutput()
  private let previewLayer = AVCaptureVideoPreviewLayer()
  private var enabled = false
  private var sessionConfigured = false
  private var lastVisionTime: CFTimeInterval = 0
  private var captureContinuation: CheckedContinuation<[String: Any], Error>?
  private var observers: [NSObjectProtocol] = []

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
    let captureSession = session
    sessionQueue.async {
      if captureSession.isRunning {
        captureSession.stopRunning()
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    previewLayer.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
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
        if self.captureContinuation != nil {
          continuation.resume(throwing: DetectorError.busy)
          return
        }
        guard self.session.isRunning, self.photoOutput.connection(with: .video) != nil else {
          continuation.resume(throwing: DetectorError.unavailable)
          return
        }
        self.captureContinuation = continuation
        let settings = self.makePhotoSettings()
        self.photoOutput.capturePhoto(with: settings, delegate: self)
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
    }

    if #available(iOS 16.0, *) {
      let largest = device.activeFormat.supportedMaxPhotoDimensions.max { a, b in
        Int(a.width) * Int(a.height) < Int(b.width) * Int(b.height)
      }
      if let largest {
        photoOutput.maxPhotoDimensions = largest
      }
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

    session.commitConfiguration()
    sessionConfigured = true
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
    settings.photoQualityPrioritization = .quality
    return settings
  }

  func captureOutput(
    _ output: AVCaptureOutput,
    didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    if captureContinuation != nil { return }
    let now = CACurrentMediaTime()
    if now - lastVisionTime < 1.0 / 12.0 { return }
    lastVisionTime = now

    let handler = VNImageRequestHandler(cmSampleBuffer: sampleBuffer, orientation: .right, options: [:])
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
    let continuation = captureContinuation
    captureContinuation = nil
    if let error {
      continuation?.resume(throwing: error)
      return
    }
    guard let data = photo.fileDataRepresentation() else {
      continuation?.resume(throwing: DetectorError.noPhoto)
      return
    }
    let dimensions = photo.resolvedSettings.photoDimensions
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("tencheck-card-\(UUID().uuidString).jpg")
    do {
      try data.write(to: url, options: .atomic)
    } catch {
      continuation?.resume(throwing: error)
      return
    }
    continuation?.resume(returning: [
      "uri": url.absoluteString,
      "width": Int(dimensions.width),
      "height": Int(dimensions.height)
    ])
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

private enum DetectorError: LocalizedError {
  case unavailable
  case busy
  case noPhoto

  var errorDescription: String? {
    switch self {
    case .unavailable: return "Live card detector is unavailable"
    case .busy: return "Capture already in progress"
    case .noPhoto: return "Camera did not return a photo"
    }
  }
}
