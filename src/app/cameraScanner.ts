import { useSyncExternalStore } from "react";
import { useRepositories } from "./repositories";

// Whether this device scans with its camera (2026-12-25): the switch in Settings, Appearance, kept
// on this device like Dark mode and off at first, and only on phones and tablets. While it is
// off, none of the scanner's own code (features/scanner) is loaded.

// Phones and tablets: where the MENU button shows (under 900 px), and a bigger touch screen
// without a mouse. On a laptop nothing changes.
const NARROW = "(max-width: 899px)";
const TOUCH = "(pointer: coarse)";
const MOUSE = "(any-pointer: fine)";
// At 320 px the search box says only "Search..." so SCAN keeps its word.
const TINY = "(max-width: 359px)";

const queries = [NARROW, TOUCH, MOUSE, TINY];

function matches(query: string) {
  return typeof window.matchMedia === "function" ? window.matchMedia(query).matches : false;
}

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const lists = queries.map((query) => window.matchMedia(query));
  lists.forEach((list) => list.addEventListener?.("change", onChange));
  return () => lists.forEach((list) => list.removeEventListener?.("change", onChange));
}

function snapshot() {
  const canScan = matches(NARROW) || (matches(TOUCH) && !matches(MOUSE));
  return `${canScan ? "scan" : "no"}|${matches(TINY) ? "tiny" : "wide"}`;
}

/** Whether this screen can have SCAN, and whether it is so narrow the search box says less. */
export function useScannerDevice() {
  const value = useSyncExternalStore(subscribe, snapshot);
  return { canScan: value.startsWith("scan"), tiny: value.endsWith("tiny") };
}

/** Whether SCAN shows here: a phone or tablet whose switch is on. */
export function useCameraScanner() {
  const { settings } = useRepositories();
  const { canScan, tiny } = useScannerDevice();
  const switchedOn = useSyncExternalStore(
    settings.subscribe,
    () => settings.device().cameraScanner === true,
  );
  return { on: canScan && switchedOn, tiny };
}
