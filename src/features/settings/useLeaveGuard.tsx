import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLocation } from "react-router";
import { ConfirmDialog, type ConfirmQuestion } from "../../app/ConfirmDialog";
import { holdBack } from "./historyGuard";

export const LEAVE_QUESTION: ConfirmQuestion = {
  title: "Leave without saving?",
  message: "The changes on this page will be lost.",
  confirmLabel: "Leave",
  cancelLabel: "Stay",
  tone: "danger",
};

/**
 * Asks "Leave without saving?" (Stay or Leave) before a page with unsaved changes is left: by a
 * link anywhere in the app, by the browser's or phone's Back and Forward, or by the page's own
 * buttons, which go through `leave`. Reloading or closing the browser tab gets the browser's own
 * question, as before. Leave throws the changes away (`discard`), then goes.
 *
 * The app's router (BrowserRouter) has no way to hold a Back, so this listens before it does
 * (historyGuard.ts): a Back that would leave is undone at once, unseen by the router, and done
 * again after Leave.
 */
export function useLeaveGuard({
  dirty,
  leaving,
  discard,
  inside,
}: {
  dirty: boolean;
  /** Whether going to this address leaves the page that is open. */
  leaving: (pathname: string) => boolean;
  discard: () => void;
  /** Links in here ask through `leave` themselves. */
  inside: RefObject<HTMLElement | null>;
}) {
  const location = useLocation();
  const [asking, setAsking] = useState<{ go: () => void } | null>(null);
  const live = useRef({ dirty, leaving, discard });
  useLayoutEffect(() => {
    live.current = { dirty, leaving, discard };
  });
  // After Leave, nothing asks again until the page has gone.
  const gone = useRef(false);
  // Where this page is in the browser's history (the router's own count).
  const here = useRef<number | null>(null);
  useLayoutEffect(() => {
    gone.current = false;
    const index = (window.history.state as { idx?: unknown } | null)?.idx;
    here.current = typeof index === "number" ? index : null;
  }, [location.key]);

  const leave = useCallback((pathname: string, go: () => void) => {
    if (!live.current.dirty || gone.current || !live.current.leaving(pathname)) {
      go();
      return;
    }
    setAsking({ go });
  }, []);

  // A link anywhere else in the app: the menu, or a link on another part of the screen.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!live.current.dirty || gone.current) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || inside.current?.contains(link)) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      // An email or phone link opens another app; the page stays.
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      if (url.origin === window.location.origin && !live.current.leaving(url.pathname)) return;
      event.preventDefault();
      event.stopPropagation();
      // After Leave the same link is pressed again, so it goes exactly as it would have.
      setAsking({
        go: () => {
          if (link.isConnected) link.click();
          else window.location.assign(url.href);
        },
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [inside]);

  // Back and Forward, held before the router hears them (historyGuard.ts).
  useEffect(() => {
    let undoing = false;
    holdBack(() => {
      const index = (window.history.state as { idx?: unknown } | null)?.idx;
      // The browser coming back to this page after a held Back: the router never left it.
      if (undoing) {
        undoing = false;
        if (index === here.current) return true;
      }
      if (!live.current.dirty || gone.current) return false;
      if (!live.current.leaving(window.location.pathname)) return false;
      const steps = typeof index === "number" && here.current !== null ? index - here.current : 0;
      // Without the router's count there is no way back to the page: the browser goes.
      if (!steps) return false;
      undoing = true;
      window.history.go(-steps);
      setAsking({ go: () => window.history.go(steps) });
      return true;
    });
    return () => holdBack(null);
  }, []);

  // Reloading or closing the tab: only the browser's own question can stop that.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (gone.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const dialog = asking ? (
    <ConfirmDialog
      question={LEAVE_QUESTION}
      onAnswer={(yes) => {
        setAsking(null);
        if (!yes) return;
        gone.current = true;
        live.current.discard();
        asking.go();
      }}
    />
  ) : null;

  return { leave, dialog };
}
