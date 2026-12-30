"use strict";
// Runs before the page is drawn, so the saved light or dark theme never flashes the wrong one.
// The choice is this device's own, kept in the browser (src/repositories/keys.ts). The browser bar colour follows it.
(() => {
  let theme = "light";
  try {
    const saved = JSON.parse(localStorage.getItem("merxPrototype.settings") || "null");
    if (saved && saved.theme === "dark") theme = "dark";
  } catch {
    // Storage blocked or damaged: light.
  }
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themePreference = theme;
  const bar = theme === "dark" ? "#111916" : "#f5f4ee";
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => {
    meta.setAttribute("content", bar);
  });
})();
