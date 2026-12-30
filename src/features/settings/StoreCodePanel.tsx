import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../app/ConfirmDialog";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import storeCodeCss from "./storeCode.css?inline";

/**
 * The store's code, which a new cashier types when they register, so their request comes to this
 * store's owners. A new code stops the old one working, for a code shared too widely.
 */
export function StoreCodePanel() {
  usePageStyle("has-store-code", storeCodeCss);
  const { staff } = useRepositories();
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void staff.storeCode().then((result) => {
      if (!live) return;
      if (result.ok) setCode(result.value);
      else setMessage({ error: true, text: result.message });
    });
    return () => {
      live = false;
    };
  }, [staff]);

  async function renew() {
    setBusy(true);
    setMessage(null);
    const result = await staff.newStoreCode();
    setBusy(false);
    if (result.ok) {
      setCode(result.value);
      setMessage({ error: false, text: "New code made. The old one no longer works." });
    } else {
      setMessage({ error: true, text: result.message });
    }
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setMessage({ error: false, text: "Copied." });
    } catch {
      setMessage({ error: true, text: "Could not copy. Read the code out instead." });
    }
  }

  return (
    <section className="st-card store-code-panel" aria-labelledby="storeCodeTitle">
      <h3 id="storeCodeTitle">Store code</h3>
      <p className="settings-help">
        New cashiers type this when they register, so their request comes to you. Only owners of
        this store see it.
      </p>
      <div className="st-code-row">
        <p className="store-code" aria-live="polite">
          {code ?? "········"}
        </p>
        <div className="st-actions">
          <button type="button" className="st-b" disabled={!code} onClick={() => void copy()}>
            Copy
          </button>
          <button
            type="button"
            className="st-b"
            disabled={!code || busy}
            onClick={() => setAsking(true)}
          >
            {busy ? "Making a new code…" : "Make a new code"}
          </button>
        </div>
      </div>
      {message && (
        <p
          className={message.error ? "settings-status settings-status-error" : "settings-status"}
          role={message.error ? "alert" : "status"}
        >
          {message.text}
        </p>
      )}
      {asking && (
        <ConfirmDialog
          question={{
            title: "Make a new store code?",
            message:
              "The old code stops working at once. Anyone who has not registered yet needs the new one.",
            confirmLabel: "Make a new code",
            cancelLabel: "Keep this code",
          }}
          onAnswer={(yes) => {
            setAsking(false);
            if (yes) void renew();
          }}
        />
      )}
    </section>
  );
}
