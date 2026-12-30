// Looks only inside the frame (decided 2026-12-25). Nothing here leaves the phone.

/** A part of the video, in the video's own pixels. */
export type Spot = { x: number; y: number; width: number; height: number };

/**
 * What the video shows inside `frame` (on screen, in `box`). The video fills the box as
 * object-fit: cover does. Null before the video has a picture.
 */
export function spotInFrame(
  video: HTMLVideoElement,
  box: HTMLElement,
  frame: HTMLElement,
): Spot | null {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const area = box.getBoundingClientRect();
  const inside = frame.getBoundingClientRect();
  if (!vw || !vh || !area.width || !area.height) return null;
  const scale = Math.max(area.width / vw, area.height / vh);
  const offsetX = (vw * scale - area.width) / 2;
  const offsetY = (vh * scale - area.height) / 2;
  const x = Math.max(0, (inside.left - area.left + offsetX) / scale);
  const y = Math.max(0, (inside.top - area.top + offsetY) / scale);
  const width = Math.min(vw - x, inside.width / scale);
  const height = Math.min(vh - y, inside.height / scale);
  return width > 1 && height > 1 ? { x, y, width, height } : null;
}

/** How bright a picture is on average (0 to 255), and how much of it is almost white (0 to 1). */
export type Brightness = { average: number; shiny: number };

const LOOK_WIDTH = 160;
const ALMOST_WHITE = 250;
let small: HTMLCanvasElement | null = null;

/** Looks at a small copy of the part inside the frame. */
export function brightnessOf(video: HTMLVideoElement, spot: Spot): Brightness | null {
  small ??= document.createElement("canvas");
  small.width = LOOK_WIDTH;
  small.height = Math.max(1, Math.round((LOOK_WIDTH * spot.height) / spot.width));
  const g = small.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(video, spot.x, spot.y, spot.width, spot.height, 0, 0, small.width, small.height);
  return measure(g.getImageData(0, 0, small.width, small.height).data);
}

export function measure(pixels: Uint8ClampedArray): Brightness {
  let total = 0;
  let white = 0;
  const count = pixels.length / 4;
  for (let i = 0; i < pixels.length; i += 4) {
    const level =
      ((pixels[i] ?? 0) * 77 + (pixels[i + 1] ?? 0) * 150 + (pixels[i + 2] ?? 0) * 29) / 256;
    total += level;
    if (level > ALMOST_WHITE) white++;
  }
  return { average: total / count, shiny: white / count };
}
