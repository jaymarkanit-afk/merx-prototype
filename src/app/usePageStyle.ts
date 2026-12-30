import { useEffect } from "react";

/**
 * Gives a page the old app's look for as long as it is open: its body class, and its old CSS
 * file. Each old page loaded only its own CSS, and some of their class names repeat, so a page's
 * CSS is added when it opens and removed when it closes, never left behind for the next page.
 */
export function usePageStyle(bodyClass: string, css: string) {
  useEffect(() => {
    const style = document.createElement("style");
    style.dataset.pageStyle = bodyClass;
    style.textContent = css;
    document.head.append(style);
    document.body.classList.add(bodyClass);
    return () => {
      style.remove();
      document.body.classList.remove(bodyClass);
    };
  }, [bodyClass, css]);
}
