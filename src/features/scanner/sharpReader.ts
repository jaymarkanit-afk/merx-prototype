// How our own reader looks at a picture (2026-12-25): the owner's reader code, tested on 540 made-up
// hard cases (dark, blurry, far away, shaky, turned, shiny, crumpled, pale). Its numbers stay as
// they are. Each picture is looked at in one of 6 ways, and a number counts only by a vote.

export type Way = {
  /** Size. */
  s: number;
  /** Degrees. */
  turn?: number;
  /** Smooth along the bars. */
  k?: number;
  /** Sharpen across the bars. */
  r?: number;
  a?: number;
};

export const WAYS: readonly Way[] = [
  { s: 1 },
  { s: 2, k: 6, r: 5, a: 3 },
  { s: 1, turn: 45 },
  { s: 1, turn: -45 },
  { s: 2, k: 3, r: 4, a: 2.5 },
  { s: 1.5, k: 14, r: 6, a: 4 },
];
export const wayAt = (index: number): Way => WAYS[index] ?? { s: 1 };

type Canvas = HTMLCanvasElement | OffscreenCanvas;
let canvas: Canvas | null = null;

/** The part (x, y, width, height) of a picture, drawn and cleaned this way. */
export function prepare(
  source: CanvasImageSource,
  x: number,
  y: number,
  width: number,
  height: number,
  way: Way,
): Canvas {
  // In a worker there is no document.
  canvas ??=
    typeof document === "undefined" ? new OffscreenCanvas(1, 1) : document.createElement("canvas");
  let top = y;
  let tall = height;
  if (way.r) {
    // The cleaned ways use only the middle, so cheap phones keep up.
    top += height * 0.2;
    tall *= 0.6;
  }
  const w = (canvas.width = Math.round(width * way.s));
  const h = (canvas.height = Math.round(tall * way.s));
  const g = canvas.getContext("2d", { willReadFrequently: true }) as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!g) return canvas;
  g.fillStyle = "#888";
  g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.rotate(((way.turn ?? 0) * Math.PI) / 180);
  g.drawImage(source, x, top, width, tall, -w / 2, -h / 2, w, h);
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!way.r) return canvas;
  const image = g.getImageData(0, 0, w, h);
  clean(image.data, w, h, way);
  g.putImageData(image, 0, 0);
  return canvas;
}

/** Turns the pixels gray, smooth along the bars and sharp across them. */
export function clean(pixels: Uint8ClampedArray, w: number, h: number, way: Way) {
  const n = w * h;
  const smooth = new Float32Array(n);
  const gray = new Float32Array(n);
  for (let i = 0; i < n; i++)
    gray[i] =
      ((pixels[i * 4] ?? 0) * 77 + (pixels[i * 4 + 1] ?? 0) * 150 + (pixels[i * 4 + 2] ?? 0) * 29) /
      256;

  // Smooth up and down: less noise, and the bars stay sharp.
  const k = way.k ?? 0;
  const across = 2 * k + 1;
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -k; y <= k; y++) sum += gray[Math.min(Math.max(y, 0), h - 1) * w + x] ?? 0;
    for (let y = 0; y < h; y++) {
      smooth[y * w + x] = sum / across;
      sum +=
        (gray[Math.min(y + k + 1, h - 1) * w + x] ?? 0) - (gray[Math.max(y - k, 0) * w + x] ?? 0);
    }
  }

  // Stretch from the darkest 2% to the brightest 2%.
  const counts = new Uint32Array(256);
  let counted = 0;
  for (let i = 0; i < n; i += 7) {
    const level = (smooth[i] ?? 0) | 0;
    counts[level] = (counts[level] ?? 0) + 1;
    counted++;
  }
  let low = 0;
  let high = 255;
  let sum = 0;
  while (low < 255 && (sum += counts[low] ?? 0) < counted * 0.02) low++;
  sum = 0;
  while (high > low && (sum += counts[high] ?? 0) < counted * 0.02) high--;
  const stretch = 255 / Math.max(high - low, 8);
  for (let i = 0; i < n; i++) smooth[i] = ((smooth[i] ?? 0) - low) * stretch;

  // Sharpen left and right.
  const r = way.r ?? 0;
  const a = way.a ?? 0;
  const wide = 2 * r + 1;
  const line = new Float32Array(w);
  const once = new Float32Array(w);
  const average = (from: Float32Array, start: number, to: Float32Array) => {
    let total = 0;
    for (let x = -r; x <= r; x++) total += from[start + Math.min(Math.max(x, 0), w - 1)] ?? 0;
    for (let x = 0; x < w; x++) {
      to[x] = total / wide;
      total +=
        (from[start + Math.min(x + r + 1, w - 1)] ?? 0) - (from[start + Math.max(x - r, 0)] ?? 0);
    }
  };
  for (let y = 0; y < h; y++) {
    const row = y * w;
    average(smooth, row, once);
    average(once, 0, line);
    for (let x = 0; x < w; x++) {
      const here = smooth[row + x] ?? 0;
      const level = Math.max(0, Math.min(255, here + a * (here - (line[x] ?? 0))));
      const i = (row + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = level;
    }
  }
}

export type FoundCode = {
  rawValue: string;
  format: string;
  cornerPoints: readonly { x: number; y: number }[];
};

/** Skips a read that came from only a thin line of the picture: most wrong numbers do. */
export function solid(found: readonly FoundCode[], size: number): string[] {
  return found
    .filter(({ cornerPoints: [a, b, c], format, rawValue }) => {
      if (!a || !b || !c) return false;
      const thin = Math.min(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(b.x - c.x, b.y - c.y));
      return thin / size >= 8 && (format !== "itf" || rawValue.length === 14);
    })
    .map(({ rawValue }) => rawValue);
}

/**
 * Which way to try next. Every other picture uses the way that worked last on this phone. After a
 * read, it looks again at once: first in another way, then in the same way.
 */
export function chooser(saved = 0) {
  let best = saved;
  let pictures = 0;
  let turn = 0;
  let again: number[] = [];
  return {
    next(): number {
      const repeat = again.shift();
      if (repeat !== undefined) return repeat;
      if (++pictures % 2) return best;
      do turn = (turn + 1) % WAYS.length;
      while (turn === best);
      return turn;
    },
    read(way: number) {
      if (!again.length) again = [way === 0 ? 1 : 0, way, way, way];
    },
    won(way: number) {
      best = way;
      again = [];
    },
  };
}

/**
 * When a number counts, from the last 12 pictures:
 * - a product in the store: 2 reads if one is the picture as it is, or else 3
 * - a number that isn't in the store: 5 reads, because almost every wrong number looks like a new
 *   product
 * - if another number was read too: 2 more reads, and at least 3 times as many as the other
 */
export function voter(inStore: (code: string) => boolean) {
  let last: [code: string, way: number][] = [];
  return {
    /** The codes of one picture. Returns the number that counts now, or "". */
    add(codes: readonly string[], way: number): string {
      const different = [...new Set(codes)];
      last.push([different.length === 1 ? (different[0] ?? "") : "", way]);
      if (last.length > 12) last.shift();
      const votes = new Map<string, { reads: number; ways: Set<number> }>();
      for (const [code, seenIn] of last) {
        if (!code) continue;
        const vote = votes.get(code) ?? { reads: 0, ways: new Set<number>() };
        vote.reads++;
        vote.ways.add(seenIn);
        votes.set(code, vote);
      }
      const [first, second] = [...votes].sort((a, b) => b[1].reads - a[1].reads);
      if (!first) return "";
      const [code, { reads, ways }] = first;
      const other = second?.[1].reads ?? 0;
      const need = (inStore(code) ? (ways.has(0) && ways.size > 1 ? 2 : 3) : 5) + (other ? 2 : 0);
      return reads >= need && reads >= other * 3 ? code : "";
    },
    clear() {
      last = [];
    },
  };
}
