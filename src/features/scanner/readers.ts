// The two barcode readers (decided 2026-12-25). The phone's own reader (BarcodeDetector) goes first
// if it reads EAN-13. Our own reader is loaded only when needed: there is no phone reader, it gives
// an error, or nothing was read for 2 seconds, also after earlier reads. It works in a Web Worker,
// so the buttons always answer at once, or on the page where a phone has no such worker.
import { isBarcode } from "../../domain/barcodes";
import { FORMATS, type Detector, type WorkerAnswer } from "./formats";
import type { Spot } from "./frame";
import { prepare, solid, wayAt, type FoundCode } from "./sharpReader";

/** Nothing read for this long, at any time: our own reader helps, until the camera closes. */
export const OWN_READER_AFTER_MS = 2000;

type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

/** Reads one part of a picture and gives the numbers in it. */
export type PictureReader = {
  read(video: HTMLVideoElement, spot: Spot, way: number): Promise<string[]>;
  close(): void;
};

/** The phone's own reader, if it has one that reads EAN-13; null otherwise. */
export async function phoneReader(): Promise<PictureReader | null> {
  const Phone = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (!Phone) return null;
  try {
    const supported = await Phone.getSupportedFormats();
    if (!supported.includes("ean_13")) return null;
    const detector = new Phone({ formats: FORMATS.filter((format) => supported.includes(format)) });
    return {
      async read(video, { x, y, width, height }) {
        const found = await detector.detect(prepare(video, x, y, width, height, wayAt(0)));
        return found.filter(allowed).map(({ rawValue }) => rawValue);
      },
      close: () => undefined,
    };
  } catch {
    return null;
  }
}

function allowed({ format, rawValue }: FoundCode) {
  return FORMATS.includes(format) && (format !== "itf" || /^\d{14}$/.test(rawValue));
}

/** Only what can be a barcode; anything else is ignored, never opened or run. */
export const onlyBarcodes = (codes: string[]) => codes.filter(isBarcode);

async function readerInWorker(): Promise<PictureReader> {
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined")
    throw new Error("No worker for pictures");
  const worker = new Worker(new URL("./sharpWorker.ts", import.meta.url), { type: "module" });
  // One picture at a time: the next is sent after this one's answer.
  const answer = () =>
    new Promise<string[]>((done, fail) => {
      worker.onmessage = ({ data }: MessageEvent<WorkerAnswer>) => {
        if ("failed" in data) fail(new Error(data.failed));
        else done("codes" in data ? data.codes : []);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        fail(new Error("The reader's worker stopped"));
      };
    });
  try {
    await answer();
  } catch (error) {
    worker.terminate();
    throw error;
  }
  return {
    async read(video, { x, y, width, height }, way) {
      const picture = await createImageBitmap(video, x, y, width, height);
      const codes = answer();
      worker.postMessage({ picture, way }, [picture]);
      return codes;
    },
    close: () => worker.terminate(),
  };
}

async function readerOnPage(): Promise<PictureReader> {
  const { makeOwnReader } = await import("./ownReader");
  const detector = await makeOwnReader(FORMATS);
  return {
    async read(video, { x, y, width, height }, way) {
      const look = wayAt(way);
      return solid(await detector.detect(prepare(video, x, y, width, height, look)), look.s);
    },
    close: () => undefined,
  };
}

/** Our own reader. Its code and its .wasm file come from our own /assets, only when asked for. */
export async function ownReader(): Promise<PictureReader> {
  let reader: PictureReader;
  let inWorker = true;
  try {
    reader = await readerInWorker();
  } catch {
    reader = await readerOnPage();
    inWorker = false;
  }
  return {
    async read(video, spot, way) {
      try {
        return await reader.read(video, spot, way);
      } catch (error) {
        if (!inWorker) throw error;
        // The worker stopped: go on without it.
        reader.close();
        reader = await readerOnPage();
        inWorker = false;
        return reader.read(video, spot, way);
      }
    },
    close: () => reader.close(),
  };
}
