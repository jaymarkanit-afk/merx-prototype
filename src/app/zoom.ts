import { useLayoutEffect } from "react";

// Pinching and double-tapping don't zoom, so the register stays steady in the hand. Only the
// viewport tag and CSS touch-action (styles.css, html.no-zoom) do it. Ctrl + and Ctrl - still work.
const ZOOM_BLOCKED = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no";

export function useAppZoom(): void {
  useLayoutEffect(() => {
    const tag = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (tag) tag.content = ZOOM_BLOCKED;
    document.documentElement.classList.add("no-zoom");
  }, []);
}
