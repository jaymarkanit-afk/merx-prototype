/** Everything this demo keeps in the browser starts with this, so it never mixes with another app. */
export const STORAGE_PREFIX = "merxPrototype.";

/** What this device keeps for itself. The demo's data has its own key (demo/demoStore.ts). */
export const STORAGE_KEYS = {
  heldCarts: `${STORAGE_PREFIX}heldCarts`,
  checkoutDraft: `${STORAGE_PREFIX}checkoutDraft`,
  favoriteProducts: `${STORAGE_PREFIX}favoriteProducts`,
  recentProducts: `${STORAGE_PREFIX}recentProducts`,
  // public/theme-early.js reads this one too.
  settings: `${STORAGE_PREFIX}settings`,
} as const;
