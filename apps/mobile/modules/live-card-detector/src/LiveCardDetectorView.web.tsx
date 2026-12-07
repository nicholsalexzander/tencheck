import { View } from "react-native";

import type { LiveCardDetectorViewProps } from "./LiveCardDetector.types";

/** Web has no live detector; render an empty surface so imports do not throw. */
export default function LiveCardDetectorView(_props: LiveCardDetectorViewProps) {
  return <View />;
}
