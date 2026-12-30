/** The browser bar colour of each theme, the same as the page background. */
export const THEME_BAR_COLOR = { light: "#f5f4ee", dark: "#111916" } as const;

/**
 * Switches the whole app to light or dark at once: the page colours (html[data-theme]) and the
 * browser bar. public/theme-early.js does the same before the first paint on a reload.
 */
export function applyTheme(theme: "light" | "dark") {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themePreference = theme;
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.setAttribute("content", THEME_BAR_COLOR[theme]);
  }
}
