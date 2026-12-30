// Our own reader in a Web Worker (2026-12-25): cleaning and reading one picture can take longer than a
// tap may wait on a cheap phone, so it happens here. The picture stays on the phone.
import { FORMATS, type WorkerAnswer } from "./formats";
import { makeOwnReader } from "./ownReader";
import { prepare, solid, wayAt } from "./sharpReader";

const page = globalThis as unknown as {
  postMessage(answer: WorkerAnswer): void;
  onmessage: ((event: MessageEvent<{ picture: ImageBitmap; way: number }>) => void) | null;
};
const failed = (error: unknown) => page.postMessage({ failed: String(error) });

async function start() {
  if (!new OffscreenCanvas(1, 1).getContext("2d")) throw new Error("No canvas in a worker");
  const reader = await makeOwnReader(FORMATS);
  page.onmessage = ({ data: { picture, way } }) => {
    const look = wayAt(way);
    const cleaned = prepare(picture, 0, 0, picture.width, picture.height, look);
    picture.close();
    reader.detect(cleaned).then((found) => {
      page.postMessage({ codes: solid(found, look.s) });
    }, failed);
  };
  page.postMessage({ ready: true });
}
start().catch(failed);
