// The store's name and logo. They come only from here: nobody can change them in the app
// (not in Settings or an import), and every page reads them from here.
// To change them, edit the two lines below.
import logo from "../assets/brand/merx-icon.svg";
import printLogo from "../assets/brand/merx-icon-96.png";

export const STORE = {
  /** Shown in the header, the sign-in page, receipts and exported files. */
  name: "Merx",
  /** The picture beside the name. Replace the file, or point this at another file in assets/. */
  logo,
  /** The same picture as a PNG, for PDF exports (the PDF library cannot draw an SVG). */
  printLogo,
} as const;
