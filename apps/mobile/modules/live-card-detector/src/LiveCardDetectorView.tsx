import { requireNativeView } from "expo";
import { forwardRef, type ComponentType, type Ref } from "react";
import { View } from "react-native";

import type { LiveCardDetectorViewHandle, LiveCardDetectorViewProps } from "./LiveCardDetector.types";

type NativeProps = LiveCardDetectorViewProps & { ref?: Ref<LiveCardDetectorViewHandle> };

function loadNative(): ComponentType<NativeProps> | null {
  try {
    return requireNativeView<LiveCardDetectorViewProps>("LiveCardDetector") as ComponentType<NativeProps>;
  } catch {
    return null;
  }
}

const NativeView = loadNative();

const LiveCardDetectorView = forwardRef<LiveCardDetectorViewHandle, LiveCardDetectorViewProps>(
  function LiveCardDetectorView(props, ref) {
    if (!NativeView) {
      return <View style={props.style} />;
    }
    return <NativeView {...props} ref={ref} />;
  },
);

export default LiveCardDetectorView;
