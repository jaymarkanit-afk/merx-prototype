import type { FoundCode } from "./sharpReader";

// Never QR codes. No UPC-E: a normal barcode is sometimes read as a wrong UPC-E number.
export const FORMATS = ["ean_13", "ean_8", "upc_a", "code_128", "code_39", "itf"];

export type Detector = { detect(source: CanvasImageSource): Promise<FoundCode[]> };

/** What the reader's worker says: it can start, the numbers of one picture, or that it failed. */
export type WorkerAnswer = { ready: true } | { codes: string[] } | { failed: string };
