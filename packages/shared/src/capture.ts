export const CAPTURE_TIPS = [
  {
    id: "framing",
    title: "Fill the frame",
    body: "Keep all four corners inside the guides, with a little margin so edges stay readable.",
  },
  {
    id: "centering",
    title: "Square to the card",
    body: "Shoot from directly above. Tilted shots warp centering and can fake a 10 or a 7.",
  },
  {
    id: "corners",
    title: "Corners in focus",
    body: "Tap to focus on a corner. Soft focus here is a reshoot, not a free pass.",
  },
  {
    id: "edges",
    title: "Out of the sleeve",
    body: "Take the card out of a sleeve, top-loader, or card saver. Holder haze is not the card.",
  },
  {
    id: "surface",
    title: "Even light, no glare",
    body: "Use diffuse light. Skip on-camera flash. Glare hides scratches and gloss.",
  },
] as const;

/** Live viewfinder tips shown during capture (short, actionable). */
export const LIVE_CAPTURE_TIPS = [
  "Fill the frame",
  "Avoid glare",
  "Flat surface",
] as const;

/** Persistent scan-screen line. One surface, card filling the finder. */
export const SCAN_SURFACE_HINT = "Use one plain surface that fills the whole view";

export const CAPTURE_GUIDANCE_RESHOOT = [
  "Plain contrasting background",
  "Card out of sleeve and top-loader",
  "Front and back, one card filling the frame",
  "Camera square to the card",
  "Even diffuse light, no flash bounce",
  "All four corners in frame",
];
