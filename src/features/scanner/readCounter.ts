// Keeps one item from being added twice (decided 2026-12-25): a number that counted is ignored until
// it has been out of view for 1 second. When a number counts is the vote's work (sharpReader.ts).
import { barcodeForms } from "../../domain/barcodes";

export const OUT_OF_VIEW_MS = 1000;

/** The 12- and 13-digit forms of one barcode are the same barcode. */
const same = (code: string) => barcodeForms(code).sort()[0] ?? code;

export class ReadCounter {
  /** Each number already counted, and when it was last seen. */
  private readonly held = new Map<string, number>();

  /** Reading begins again (after a question, or another screen) with this item maybe still there. */
  hold(code: string, now: number) {
    this.held.set(same(code), now);
  }

  /** The camera saw this number at `now` ms. Whether it is one that already counted. */
  saw(code: string, now: number): boolean {
    for (const [number, seenAt] of this.held)
      if (now - seenAt > OUT_OF_VIEW_MS) this.held.delete(number);
    if (!this.held.has(same(code))) return false;
    this.held.set(same(code), now);
    return true;
  }

  /** The vote chose this number at `now` ms. Whether it counts, or is still the same item. */
  count(code: string, now: number): boolean {
    if (this.saw(code, now)) return false;
    this.held.set(same(code), now);
    return true;
  }
}
