import { useEffect, useRef, useState } from "react";
import "../../app/cards/useCardReader";

type Tap = {
  text: string;
  keys: { key: string; code: string }[];
  length: number;
  allDigits: boolean;
  gaps: number[];
  averageGap: number;
  terminator: string;
  recognized: boolean;
  problem: string;
};
type TestingReader = {
  startTest(listener: (tap: Tap) => void): void;
  stopTest(): void;
};

const TAPS_SHOWN = 5;

/** The old usbReaderTapLines: what the reader sent, and whether it would count as a card. */
function tapLines(tap: Tap): string[] {
  return [
    `Length: ${tap.length}`,
    `Digits only: ${tap.allDigits ? "yes" : "no"}`,
    `Keys: ${tap.keys.map(({ key, code }) => `${key} (${code || "no code"})`).join(", ")}`,
    `Gaps: ${tap.gaps.map((gap) => `${gap.toFixed(1)} ms`).join(", ") || "none"}`,
    `Average gap: ${tap.averageGap.toFixed(1)} ms`,
    `Terminator: ${tap.terminator}`,
    tap.recognized ? "Would be accepted as a card" : `Rejected because: ${tap.problem}`,
  ];
}

type NfcState = { variant: string; icon: string; text: string; explanation: string };

/** The old checkNfcDeviceStatus, as a value. */
function nfcState(supported: boolean, secure: boolean, permission: string): NfcState {
  if (!secure)
    return {
      variant: "warning",
      icon: "!",
      text: "Secure connection required",
      explanation:
        "NFC needs a secure connection. Open Merx over HTTPS or on localhost to check NFC availability.",
    };
  if (!supported)
    return {
      variant: "neutral",
      icon: "?",
      text: "Phone only",
      explanation:
        "Phone NFC works in Chrome on an Android phone. On this computer, use the USB card reader below.",
    };
  if (permission === "granted")
    return {
      variant: "success",
      icon: "✓",
      text: "Supported and allowed",
      explanation: "NFC is ready to use. Make sure NFC is turned on in your phone settings.",
    };
  if (permission === "prompt")
    return {
      variant: "warning",
      icon: "!",
      text: "Supported, not asked yet",
      explanation:
        "NFC is available. The browser will ask for permission the first time you scan a card on the Suki Rewards page.",
    };
  if (permission === "denied")
    return {
      variant: "danger",
      icon: "×",
      text: "Supported, but blocked",
      explanation:
        "NFC access was blocked for this site. Open your browser's site settings, allow NFC for this site, then press Check again.",
    };
  return {
    variant: "neutral",
    icon: "?",
    text: "Unknown",
    explanation:
      "The browser supports NFC, but it cannot report the current permission. Check your browser and device settings before scanning.",
  };
}

const permissionLabel = (permission: string) =>
  ({ granted: "granted", denied: "denied", prompt: "not asked" })[permission] ?? "unknown";

/**
 * The old Device status and USB card reader sections (js/settings-device.js), on the Suki Rewards
 * page. While a test runs, the reader takes every key, so leaving the page (`active` false) stops
 * the test: typing on another page works as usual.
 */
export function DeviceStatus({ active = true }: { active?: boolean }) {
  const [nfc, setNfc] = useState<{ state: NfcState; details: string } | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [reader, setReader] = useState({ title: "", help: "" });
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState("Press Test, then tap a card on the reader.");
  const [taps, setTaps] = useState<{ id: number; tap: Tap; copied: boolean }[]>([]);
  const tapId = useRef(0);
  const testButton = useRef<HTMLButtonElement>(null);

  async function check(confirm = false) {
    const supported = "NDEFReader" in window;
    const secure = window.isSecureContext;
    let permission = "unknown";
    if (supported && secure && typeof navigator.permissions?.query === "function") {
      try {
        permission = (await navigator.permissions.query({ name: "nfc" as PermissionName })).state;
      } catch {
        permission = "unknown";
      }
    }
    setNfc({
      state: nfcState(supported, secure, permission),
      details: `Browser support: ${supported ? "Yes" : "No"} · Secure connection: ${secure ? "Yes" : "No"} · Permission: ${permissionLabel(permission)}`,
    });
    if (confirm) {
      setConfirmation("Checked just now");
      window.setTimeout(() => setConfirmation(""), 3000);
    }
  }

  useEffect(() => {
    // The first check starts after this effect, as the old page's ran after the page loaded.
    void Promise.resolve().then(() => check());
    window.miniMartCardReader.onStatus(({ title, help }) => setReader({ title, help }));
    const testingReader = window.miniMartCardReader as unknown as TestingReader;
    return () => testingReader.stopTest();
  }, []);

  function stopTest() {
    (window.miniMartCardReader as unknown as TestingReader).stopTest();
    setTesting(false);
    setTestStatus("Test stopped. Press Test, then tap a card on the reader.");
  }

  // Leaving the page stops a test: the test ends here, and the reader just after.
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active && testing) {
      setTesting(false);
      setTestStatus("Test stopped. Press Test, then tap a card on the reader.");
    }
  }
  useEffect(() => {
    if (!testing) (window.miniMartCardReader as unknown as TestingReader).stopTest();
  }, [testing]);

  function toggleTest() {
    const testingReader = window.miniMartCardReader as unknown as TestingReader;
    if (testing) {
      stopTest();
      return;
    }
    setTesting(true);
    testButton.current?.blur();
    setTestStatus("Testing. Tap a card on the reader now.");
    testingReader.startTest((tap) => {
      setTestStatus("Tap received. Tap again, or press Stop test.");
      tapId.current += 1;
      const id = tapId.current;
      setTaps((current) => [{ id, tap, copied: false }, ...current].slice(0, TAPS_SHOWN));
    });
  }

  return (
    <>
      <section className="st-card device-status" aria-labelledby="deviceStatusTitle">
        <div className="device-status-heading">
          <div>
            <h3 id="deviceStatusTitle">Device status</h3>
            <p className="settings-help">NFC card reader</p>
          </div>
          <button
            className="st-b device-status-check"
            id="checkNfcStatus"
            type="button"
            onClick={() => void check(true)}
          >
            CHECK AGAIN
          </button>
        </div>
        <div className="device-status-content" id="nfcStatusRegion" aria-live="polite">
          <div className="device-status-row">
            <span className="device-status-label">NFC card reader</span>
            <span
              className={`device-status-badge device-status-badge-${nfc?.state.variant ?? "neutral"}`}
              id="nfcStatusBadge"
            >
              <span aria-hidden="true">{nfc?.state.icon ?? "?"}</span>
              <span id="nfcStatusText">{nfc?.state.text ?? "Checking"}</span>
            </span>
          </div>
          <p className="device-status-explanation" id="nfcStatusExplanation">
            {nfc?.state.explanation ?? "Checking this device and browser."}
          </p>
          <p className="device-status-details" id="nfcStatusDetails">
            {nfc?.details}
          </p>
          <p className="device-status-confirmation" id="nfcStatusConfirmation" role="status">
            {confirmation}
          </p>
          <p className="settings-help nfc-troubleshooting">
            Web NFC normally requires Chrome on Android, an NFC-capable phone, and HTTPS (or
            localhost). Turn on NFC in the phone settings and allow this site if scanning is
            blocked.
          </p>
        </div>
      </section>
      <section className="st-card device-status" aria-labelledby="usbReaderTitle">
        <div className="device-status-heading">
          <div>
            <h3 id="usbReaderTitle">USB card reader</h3>
            <p className="settings-help">See exactly what your reader sends</p>
          </div>
          <button
            ref={testButton}
            className="st-b device-status-check"
            id="usbReaderTest"
            type="button"
            onClick={toggleTest}
          >
            {testing ? "STOP TEST" : "TEST"}
          </button>
        </div>
        <div className="device-status-content">
          <p className="device-status-explanation" aria-live="polite">
            <strong id="usbReaderStateTitle">{reader.title}</strong>
            <span id="usbReaderStateHelp">{reader.help}</span>
          </p>
          <p className="device-status-explanation" id="usbReaderStatus" aria-live="polite">
            {testStatus}
          </p>
          <ol className="usb-reader-taps" id="usbReaderTaps">
            {taps.map(({ id, tap, copied }) => (
              <li key={id} className="usb-reader-tap">
                <code>{tap.text}</code>
                {tapLines(tap).map((line) => (
                  <p key={line}>{line}</p>
                ))}
                <button
                  type="button"
                  className="st-b"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText([`Text: ${tap.text}`, ...tapLines(tap)].join("\n"))
                      .then(() =>
                        setTaps((current) =>
                          current.map((entry) =>
                            entry.id === id ? { ...entry, copied: true } : entry,
                          ),
                        ),
                      )
                  }
                >
                  {copied ? "COPIED" : "COPY RESULT"}
                </button>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
