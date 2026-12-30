import { createElement, useEffect, useEffectEvent, useState, type ComponentType } from "react";

/**
 * A camera screen whose code loads when it opens, over a dark screen meanwhile. If it cannot be
 * loaded (no internet, the first time), the next tap on SCAN tries again.
 */
export function LateScreen<Props extends object>({
  load,
  screen,
  onForm = false,
  onFailed,
}: {
  load: () => Promise<ComponentType<Props>>;
  /** The screen's own props. */
  screen: Props;
  /** Above the product form. */
  onForm?: boolean;
  onFailed: () => void;
}) {
  const [loaded, setLoaded] = useState<{ part: ComponentType<Props> } | null>(null);
  const failed = useEffectEvent(onFailed);
  useEffect(() => {
    let live = true;
    load().then(
      (part) => {
        if (live) setLoaded({ part });
      },
      () => {
        if (live) failed();
      },
    );
    return () => {
      live = false;
    };
  }, [load]);
  if (!loaded) return <div className={`scan-loading${onForm ? " is-form" : ""}`} />;
  return createElement(loaded.part, screen);
}
