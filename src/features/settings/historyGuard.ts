/**
 * The browser's and phone's Back and Forward, heard before the app's router hears them.
 *
 * The router (BrowserRouter) moves to the new address the moment it hears a Back, and React
 * draws that page at once, so a listener added later (when Settings opens) hears the Back only
 * after the page has already changed. App.tsx imports this file, so it listens from the start,
 * before the router does. While Settings has changes that aren't saved, it holds a Back here
 * (see useLeaveGuard); the rest of the time it lets every Back and Forward through untouched.
 */
type Hold = (event: PopStateEvent) => boolean;

let hold: Hold | null = null;

if (typeof window !== "undefined") {
  window.addEventListener(
    "popstate",
    (event) => {
      // Held: nothing after this, the router included, hears it.
      if (hold?.(event)) event.stopImmediatePropagation();
    },
    true,
  );
}

/** Settings' way to hold a Back: `next` says whether it held it. Null lets everything through. */
export function holdBack(next: Hold | null) {
  hold = next;
}
