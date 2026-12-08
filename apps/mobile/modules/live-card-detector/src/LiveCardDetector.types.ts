import type { StyleProp, ViewStyle } from "react-native";

/** Mirrors lib/card-detector/types.ts RawDetectorObservation for the native event. */
export type NativeObservation = {
  corners: {
    topLeft: { x: number; y: number };
    topRight: { x: number; y: number };
    bottomRight: { x: number; y: number };
    bottomLeft: { x: number; y: number };
  };
  confidence: number;
};

export type NativeObservationsEvent = {
  observations: NativeObservation[];
};

export type NativeErrorEvent = {
  message: string;
};

/** Release-visible focus/zoom line. Same JSON console.info path as capture_photo_size. */
export type NativeFocusLogEvent = {
  event: "live_card_detector_focus";
  lens: string;
  model: string;
  min_focus_distance_mm: number;
  computed_zoom: number;
  clamped_zoom: number;
  video_zoom_factor: number;
};

export type NativeCaptureResult = {
  uri: string;
  width: number;
  height: number;
};

export type NativeAvailability = {
  available: boolean;
  platform: string;
  reason?: string;
};

export type LiveCardDetectorViewProps = {
  /** When false, the camera session is stopped. */
  enabled?: boolean;
  onObservations?: (event: { nativeEvent: NativeObservationsEvent }) => void;
  onError?: (event: { nativeEvent: NativeErrorEvent }) => void;
  onLog?: (event: { nativeEvent: NativeFocusLogEvent }) => void;
  style?: StyleProp<ViewStyle>;
};

export type LiveCardDetectorViewHandle = {
  takePicture: () => Promise<NativeCaptureResult>;
};
