// Our own barcode reader, for phones without their own (barcode-detector 3.2.6). Loaded only when
// it is needed. By default it would download its .wasm file from another website: that is not
// allowed, so the file is served from our own /assets, and after the first use it also works
// without internet (the service worker keeps every file in /assets).
import { BarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";
import type { Detector } from "./formats";

export async function makeOwnReader(formats: string[]): Promise<Detector> {
  // Waits for the .wasm file, so a phone that cannot load it says so at once.
  await prepareZXingModule({
    overrides: {
      // Every file it asks for comes from this site: the .wasm from /assets, anything else as is.
      locateFile: (path: string) => (path.endsWith(".wasm") ? wasmUrl : path),
    },
    fireImmediately: true,
  });
  return new BarcodeDetector({ formats: formats as never }) as unknown as Detector;
}
