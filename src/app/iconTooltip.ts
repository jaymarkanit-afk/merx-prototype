// The old category icon tooltip (js/category-icon-tooltip.js), loaded as it is.
import "../../js/category-icon-tooltip.js";

declare global {
  interface Window {
    attachCategoryIconTooltip: (button: HTMLElement) => void;
  }
}

const attached = new WeakSet<HTMLElement>();

/** A ref for an icon button with data-label: shows the old tooltip on hover, focus and tap. */
export function iconTooltip(button: HTMLElement | null) {
  if (!button || attached.has(button)) return;
  attached.add(button);
  window.attachCategoryIconTooltip(button);
}
