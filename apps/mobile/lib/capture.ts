export type CaptureSide = "front" | "back";

export type CaptureState = {
  side: CaptureSide;
  frontUri: string | null;
  backUri: string | null;
  reviewUri: string | null;
};

export type CaptureDraft = {
  frontUri: string;
  backUri: string;
};

/** Camera shutter and library picker both land on the same review URI. */
export function emptyCapture(): CaptureState {
  return { side: "front", frontUri: null, backUri: null, reviewUri: null };
}

export function reviewCapturedPhoto(state: CaptureState, uri: string): CaptureState {
  return { ...state, reviewUri: uri };
}

export function retakeCapturedPhoto(state: CaptureState): CaptureState {
  return { ...state, reviewUri: null };
}

export function confirmCapturedPhoto(state: CaptureState): {
  state: CaptureState;
  draft: CaptureDraft | null;
} {
  const uri = state.reviewUri;
  if (!uri) return { state, draft: null };
  if (state.side === "front") {
    return {
      state: { side: "back", frontUri: uri, backUri: state.backUri, reviewUri: null },
      draft: null,
    };
  }
  const frontUri = state.frontUri ?? uri;
  return {
    state: { ...state, backUri: uri, reviewUri: null },
    draft: { frontUri, backUri: uri },
  };
}
