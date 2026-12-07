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
  style?: StyleProp<ViewStyle>;
};

export type LiveCardDetectorViewHandle = {
  takePicture: () => Promise<NativeCaptureResult>;
};
