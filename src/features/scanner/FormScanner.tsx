// SCAN beside Barcode in the product form (2026-12-25): the camera reads one number, shows the
// check, and the form comes back with the number filled in. Everything typed stays.
import "./scanButton.css";
import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../app/icons";
import { OptionalPart } from "../../app/OptionalPart";
import { beep, startSound } from "./beeps";
import { LateScreen } from "./LateScreen";
import { FIRST_HINT } from "./hints";
import { useScanLayer } from "./useScanLayer";

const loadScanCamera = () => import("./ScanCamera").then((module) => module.ScanCamera);

// After the check shows, the camera closes and the number is in the box.
const BACK_TO_FORM_MS = 600;

export function FormScanner({
  barcodeBox,
  inStore,
  onNumber,
  onStopped,
}: {
  barcodeBox: RefObject<HTMLInputElement | null>;
  inStore: (code: string) => boolean;
  onNumber: (code: string) => void;
  onStopped: () => void;
}) {
  const layer = useScanLayer<true>("formScanner");
  const [check, setCheck] = useState(0);
  const [reading, setReading] = useState(true);
  /** Something failed: nothing of the camera shows until the next tap on SCAN. */
  const [stopped, setStopped] = useState(false);
  const timer = useRef(0);
  const typeNext = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function stop() {
    window.clearTimeout(timer.current);
    if (layer.value) layer.close();
    setStopped(true);
    onStopped();
  }
  function open() {
    startSound();
    setStopped(false);
    setReading(true);
    layer.open(true);
  }
  function take(code: string) {
    beep("good");
    setCheck((count) => count + 1);
    setReading(false);
    timer.current = window.setTimeout(() => {
      onNumber(code);
      layer.close();
    }, BACK_TO_FORM_MS);
  }
  useEffect(() => {
    if (layer.value || !typeNext.current) return;
    typeNext.current = false;
    barcodeBox.current?.focus();
  }, [layer.value, barcodeBox]);

  return (
    <>
      <button type="button" className="scan-field-button" onClick={open}>
        <Icon name="scan" size={21} />
        SCAN
      </button>
      {layer.value &&
        !stopped &&
        createPortal(
          <OptionalPart onFailed={stop}>
            <LateScreen
              onForm
              load={loadScanCamera}
              onFailed={stop}
              screen={{
                purpose: "form",
                reading: reading,
                check: check,
                hint: FIRST_HINT,
                inStore: inStore,
                onCode: take,
                onClose: () => {
                  // Closed before the number was in the box: nothing changes.
                  window.clearTimeout(timer.current);
                  layer.close();
                },
                onType: () => {
                  typeNext.current = true;
                  // In the tap itself, so the phone's keyboard opens.
                  barcodeBox.current?.focus();
                  layer.close();
                },
                onFailed: stop,
              }}
            />
          </OptionalPart>,
          document.body,
        )}
    </>
  );
}
