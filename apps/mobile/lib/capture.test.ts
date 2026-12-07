import { describe, expect, it } from "vitest";
import {
  confirmCapturedPhoto,
  confirmScanPhotoTap,
  emptyCapture,
  retakeCapturedPhoto,
  reviewCapturedPhoto,
} from "./capture";

describe("capture flow", () => {
  it("treats a library photo the same as a camera capture on the front", () => {
    const fromCamera = reviewCapturedPhoto(emptyCapture(), "file://camera-front.jpg");
    const fromLibrary = reviewCapturedPhoto(emptyCapture(), "file://library-front.jpg");
    expect(fromCamera.reviewUri).toBe("file://camera-front.jpg");
    expect(fromLibrary.reviewUri).toBe("file://library-front.jpg");
    expect(fromCamera.side).toBe("front");
    expect(fromLibrary.side).toBe("front");
  });

  it("front confirm from library advances to back without completing the draft", () => {
    const reviewing = reviewCapturedPhoto(emptyCapture(), "file://library-front.jpg");
    const { state, draft } = confirmCapturedPhoto(reviewing);
    expect(draft).toBeNull();
    expect(state.side).toBe("back");
    expect(state.frontUri).toBe("file://library-front.jpg");
    expect(state.reviewUri).toBeNull();
  });

  it("library front + library back complete the same draft as camera captures", () => {
    const afterFront = confirmCapturedPhoto(
      reviewCapturedPhoto(emptyCapture(), "file://library-front.jpg"),
    ).state;
    const { state, draft } = confirmCapturedPhoto(
      reviewCapturedPhoto(afterFront, "file://library-back.jpg"),
    );
    expect(draft).toEqual({
      frontUri: "file://library-front.jpg",
      backUri: "file://library-back.jpg",
    });
    expect(state.backUri).toBe("file://library-back.jpg");
  });

  it("mixed camera front and library back still produce one draft", () => {
    const afterFront = confirmCapturedPhoto(
      reviewCapturedPhoto(emptyCapture(), "file://camera-front.jpg"),
    ).state;
    const { draft } = confirmCapturedPhoto(
      reviewCapturedPhoto(afterFront, "file://library-back.jpg"),
    );
    expect(draft).toEqual({
      frontUri: "file://camera-front.jpg",
      backUri: "file://library-back.jpg",
    });
  });

  it("retake clears the review URI and stays on the same side", () => {
    const reviewing = reviewCapturedPhoto(emptyCapture(), "file://library-front.jpg");
    const next = retakeCapturedPhoto(reviewing);
    expect(next.reviewUri).toBeNull();
    expect(next.side).toBe("front");
    expect(next.frontUri).toBeNull();
  });

  it("does nothing if confirm is pressed with no reviewed photo", () => {
    const { state, draft } = confirmCapturedPhoto(emptyCapture());
    expect(draft).toBeNull();
    expect(state).toEqual(emptyCapture());
  });
});

describe("Use photo lock", () => {
  it("front confirm does not lock so the back photo can still be used", () => {
    const reviewing = reviewCapturedPhoto(emptyCapture(), "file://front.jpg");
    const first = confirmScanPhotoTap({ locked: false, cap: reviewing });
    expect(first.accepted).toBe(true);
    expect(first.navigate).toBe(false);
    expect(first.locked).toBe(false);
    expect(first.draft).toBeNull();
  });

  it("double-tap on the back review navigates once", () => {
    const afterFront = confirmCapturedPhoto(
      reviewCapturedPhoto(emptyCapture(), "file://front.jpg"),
    ).state;
    const reviewingBack = reviewCapturedPhoto(afterFront, "file://back.jpg");
    const first = confirmScanPhotoTap({ locked: false, cap: reviewingBack });
    expect(first.accepted).toBe(true);
    expect(first.navigate).toBe(true);
    expect(first.locked).toBe(true);
    expect(first.draft).toEqual({
      frontUri: "file://front.jpg",
      backUri: "file://back.jpg",
    });

    const second = confirmScanPhotoTap({ locked: first.locked, cap: reviewingBack });
    expect(second.accepted).toBe(false);
    expect(second.navigate).toBe(false);
    expect(second.draft).toBeNull();
    expect(second.state).toBe(reviewingBack);
  });
});
