// The phone's back camera for scanning (decided 2026-12-25). Asked for only after a tap on SCAN.
// What it sees stays on the phone: the video is drawn on the screen and read for a barcode, and is
// never saved, sent or logged.

export type CameraProblem = "denied" | "busy";

type TrackCapabilities = MediaTrackCapabilities & {
  zoom?: { min: number; max: number; step?: number };
  torch?: boolean;
};
type TrackConstraint = MediaTrackConstraintSet & { zoom?: number; torch?: boolean };

/** Opens the back camera at 1920 x 1080 if it can. */
export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw Object.assign(new Error("No camera"), { name: "NotFoundError" });
  }
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });
}

/** Why the camera did not open: not allowed, or missing or in use by another app. */
export function cameraProblem(error: unknown): CameraProblem {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError"
    ? "denied"
    : "busy";
}

function capabilities(track: MediaStreamTrack): TrackCapabilities {
  try {
    return (track.getCapabilities?.() ?? {}) as TrackCapabilities;
  } catch {
    return {};
  }
}

/** How far the camera can zoom without asking the person anything; null when it cannot. */
export function zoomRange(track: MediaStreamTrack): { min: number; max: number } | null {
  const zoom = capabilities(track).zoom;
  if (!zoom || typeof zoom.max !== "number" || zoom.max <= 1) return null;
  return { min: zoom.min ?? 1, max: zoom.max };
}

/**
 * Zooms as close to `wanted` as the camera can (a zoom asked for when opening the camera would
 * ask for one more permission). Returns the zoom it has now, or null when it cannot zoom.
 */
export async function zoomTo(track: MediaStreamTrack, wanted: number): Promise<number | null> {
  const range = zoomRange(track);
  if (!range) return null;
  const value = Math.min(Math.max(wanted, range.min), range.max);
  try {
    await track.applyConstraints({ advanced: [{ zoom: value } as TrackConstraint] });
    return value;
  } catch {
    // The camera works without zoom too.
    return null;
  }
}

/** Whether the camera has a light Merx can turn on. */
export function hasLight(track: MediaStreamTrack): boolean {
  return capabilities(track).torch === true;
}

/** Turns the light on or off. Returns whether it worked. */
export async function setLight(track: MediaStreamTrack, on: boolean): Promise<boolean> {
  try {
    await track.applyConstraints({ advanced: [{ torch: on } as TrackConstraint] });
    return true;
  } catch {
    return false;
  }
}

/** Turns the light and the camera off. */
export function stopCamera(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    if (track.kind === "video" && hasLight(track)) void setLight(track, false);
    track.stop();
  }
}
