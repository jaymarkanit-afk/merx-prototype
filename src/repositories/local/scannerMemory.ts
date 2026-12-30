// What worked last on this device for the camera scanner: the way of looking and the zoom
// (decided 2026-12-25). Only these two numbers are kept, nothing the camera saw.

import { STORAGE_PREFIX } from "../keys";

/** How many ways the reader has to look at a barcode (features/scanner/sharpReader.ts). */
const WAY_COUNT = 6;
const KEY = `${STORAGE_PREFIX}scanner`;
export type ScanMemory = { way: number; zoom: number };
const FIRST: ScanMemory = { way: 0, zoom: 2 };

export function readScanMemory(): ScanMemory {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<ScanMemory>;
    const { way, zoom } = saved;
    return {
      way:
        Number.isInteger(way) && Number(way) >= 0 && Number(way) < WAY_COUNT
          ? Number(way)
          : FIRST.way,
      zoom: typeof zoom === "number" && zoom >= 1 && zoom <= 10 ? zoom : FIRST.zoom,
    };
  } catch {
    return FIRST;
  }
}

export function saveScanMemory(worked: Partial<ScanMemory>) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readScanMemory(), ...worked }));
  } catch {
    // Without storage, it starts the same way every time.
  }
}
