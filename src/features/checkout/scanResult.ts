import type { CheckoutProduct } from "../../repositories";

/** What a barcode did: the same for a USB scanner and the camera. */
export type ScanResult =
  | { kind: "added" | "measure"; product: CheckoutProduct }
  | { kind: "blocked"; product: CheckoutProduct; message: string }
  | { kind: "unknown" | "many"; message: string };
