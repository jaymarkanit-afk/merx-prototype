import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";

type State = Record<string, unknown> | null;

/**
 * A screen on top of the page that the phone's Back button closes, staying on the same page
 * (decided 2026-12-25): opening adds a step to the page's history, with `key` in its state, and
 * closing goes back one step. A step left in history by a reload is dropped, so the camera only
 * ever opens after a tap.
 */
export function useScanLayer<T extends string | true>(key: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const [tapped, setTapped] = useState(false);
  const state = location.state as State;
  const value = state?.[key] as T | undefined;
  const where = `${location.pathname}${location.search}${location.hash}`;

  useEffect(() => {
    if (value === undefined || tapped) return;
    const rest = Object.fromEntries(Object.entries(state ?? {}).filter(([name]) => name !== key));
    void navigate(where, { replace: true, state: Object.keys(rest).length ? rest : null });
  }, [value, tapped, state, key, navigate, where]);

  const open = useCallback(
    (next: T) => {
      setTapped(true);
      void navigate(where, { state: { ...state, [key]: next } });
    },
    [navigate, where, state, key],
  );
  /** Goes back this many of its own screens. */
  const close = useCallback((screens = 1) => void navigate(-screens), [navigate]);

  return { value: tapped ? value : undefined, open, close };
}
