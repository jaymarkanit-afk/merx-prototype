// One barcode, however it is read (decided 2026-12-25). For some barcodes (UPC-A) a USB scanner
// types 12 digits and the camera reads the same 12 with a 0 in front: both are the same barcode.

/** The ways one barcode can be written: itself, and its 12- or 13-digit twin. */
export function barcodeForms(code: string): string[] {
  const text = code.trim();
  if (/^0\d{12}$/.test(text)) return [text, text.slice(1)];
  if (/^\d{12}$/.test(text)) return [text, `0${text}`];
  return text ? [text] : [];
}

/** Whether this can be a barcode: printable characters, no spaces, at most 64. */
export function isBarcode(code: string): boolean {
  return /^[!-~]{1,64}$/.test(code);
}

/** Whether two barcodes are the same barcode, counting the 12- and 13-digit forms as one. */
export function sameBarcode(a: string, b: string): boolean {
  const left = barcodeForms(a);
  const right = b.trim();
  return right !== "" && left.includes(right);
}
