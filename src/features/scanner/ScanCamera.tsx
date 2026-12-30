// The camera screen (decided 2026-12-25): it fills the screen, shows the back camera and reads
// barcodes inside the frame by itself, about 10 times a second. There is no button to take a
// picture. What the camera sees stays on the phone: never saved, sent or logged.
import "./scanner.css";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../app/icons";
import { startSound } from "./beeps";
import {
  cameraProblem,
  hasLight,
  openCamera,
  setLight,
  stopCamera,
  zoomTo,
  type CameraProblem,
} from "./camera";
import { brightnessOf, spotInFrame } from "./frame";
import { ReadCounter } from "./readCounter";
import {
  onlyBarcodes,
  OWN_READER_AFTER_MS,
  ownReader,
  phoneReader,
  type PictureReader,
} from "./readers";
import { NO_HELP, ScanHelp, type Help } from "./scanHelp";
import { readScanMemory, saveScanMemory } from "../../repositories/local/scannerMemory";
import { chooser, voter } from "./sharpReader";

const ASK_TEXT = "Tap Allow to use the camera.";
const PICTURE_MS = 100;
const LOOK_MS = 500;
const CHECK_MS = 900;
const SLOW_MS = 1000;
const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];

export type ScanCameraProps = {
  /** Checkout, or the product form: only the last sentence when the camera is refused differs. */
  purpose: "checkout" | "form";
  /** False while something waits for the person (a new barcode, a window on top). */
  reading: boolean;
  /** A window of the page is on top of the camera: Esc belongs to it. */
  covered?: boolean;
  /** The barcode is not in the store: the frame turns red. */
  unknown?: boolean;
  /** Each new number shows the green frame and check. */
  check: number;
  /** The last number: while it stays in view it does not count again. */
  lastCode?: string | null;
  /** The line over the video, such as "Scan the next item". */
  hint: string;
  /** Whether a number belongs to a product in this store. */
  inStore: (code: string) => boolean;
  onCode: (code: string) => void;
  onClose: () => void;
  /** TYPE THE NUMBER: closes the camera and puts the cursor in the box to type in. */
  onType: () => void;
  /** Something went wrong that the person cannot help. */
  onFailed: () => void;
  /** The sheet at the bottom. */
  children?: ReactNode;
};

/**
 * "resting": 1 minute without a barcode, TAP TO SCAN AGAIN shows. "paused": the same while a
 * question is open; the question stays, and the camera comes back once it is answered.
 */
type CameraState = "opening" | "live" | "resting" | "paused" | CameraProblem;

export function ScanCamera({
  purpose,
  reading,
  covered = false,
  unknown = false,
  check,
  lastCode = null,
  hint,
  inStore,
  onCode,
  onClose,
  onType,
  onFailed,
  children,
}: ScanCameraProps) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const zoom = useRef<number | null>(null);
  const lightRefused = useRef(false);
  // After TAP TO SCAN AGAIN the person wants the item in front of the camera, also the last one.
  const scanLastAgain = useRef(false);
  const [counter] = useState(() => new ReadCounter());
  const [state, setState] = useState<CameraState>("opening");
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [light, setLightState] = useState({ has: false, on: false });
  const [checking, setChecking] = useState(false);
  const [help, setHelp] = useState<Help>(NO_HELP);
  const latest = useRef({
    state,
    light,
    reading,
    covered,
    lastCode,
    inStore,
    onCode,
    onClose,
    onFailed,
  });
  useLayoutEffect(() => {
    latest.current = {
      state,
      light,
      reading,
      covered,
      lastCode,
      inStore,
      onCode,
      onClose,
      onFailed,
    };
  });

  function openAgain() {
    setState("opening");
    setSlow(false);
    setHelp(NO_HELP);
    setAttempt((count) => count + 1);
  }

  // The camera: on while this screen shows and the page is in view, off otherwise.
  useEffect(() => {
    let live = true;
    let refused = false;
    const slowTimer = window.setTimeout(() => {
      if (live) setSlow(true);
    }, SLOW_MS);
    const stop = () => {
      stopCamera(stream.current);
      stream.current = null;
      if (video.current) video.current.srcObject = null;
      setLightState((current) => ({ ...current, on: false }));
    };
    const start = async () => {
      try {
        const opened = await openCamera();
        if (!live || document.visibilityState === "hidden") {
          stopCamera(opened);
          return;
        }
        stream.current = opened;
        const element = video.current;
        if (element) {
          element.muted = true;
          element.srcObject = opened;
          await element.play().catch(() => undefined);
        }
        const track = opened.getVideoTracks()[0];
        if (track) {
          void zoomTo(track, readScanMemory().zoom).then((now) => {
            zoom.current = now;
          });
          setLightState({ has: hasLight(track), on: false });
        }
        if (live) setState("live");
      } catch (error) {
        if (!live) return;
        refused = true;
        setState(cameraProblem(error));
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") stop();
      else if (!stream.current && !refused && !isResting(latest.current.state)) {
        setState("opening");
        void start();
      }
    };
    void start();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", stop);
    return () => {
      live = false;
      window.clearTimeout(slowTimer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [attempt]);

  // Reading: about 10 times a second, only inside the frame, each picture after the one before it
  // is done. The phone's own reader first; our own reader is loaded when there is none, when it
  // fails, or whenever nothing was read for 2 seconds, and then stays until the camera closes.
  useEffect(() => {
    if (state !== "live") return;
    let stopped = false;
    let timer = 0;
    const helper = new ScanHelp(performance.now());
    const pick = chooser(readScanMemory().way);
    const vote = voter((code) => latest.current.inStore(code));
    let wasReading = false;
    let phone: PictureReader | null = null;
    let own: PictureReader | null = null;
    let loadingOwn = false;
    let ownFailed = false;
    const fail = () => {
      if (stopped) return;
      stopped = true;
      latest.current.onFailed();
    };
    const loadOwn = () => {
      if (own || loadingOwn) return;
      loadingOwn = true;
      ownReader().then(
        (reader) => {
          if (stopped) reader.close();
          else own = reader;
        },
        () => {
          ownFailed = true;
          // With no reader at all, the camera can never read anything.
          if (!phone) fail();
        },
      );
    };
    void phoneReader().then((reader) => {
      phone = reader;
      if (!reader) loadOwn();
    });

    const readPicture = async (element: HTMLVideoElement) => {
      if (!box.current || !frame.current) return;
      const spot = spotInFrame(element, box.current, frame.current);
      if (!spot) return;
      let codes: string[] = [];
      let way = 0;
      let byOwn = false;
      if (phone) {
        try {
          codes = onlyBarcodes(await phone.read(element, spot, 0));
        } catch {
          phone = null;
          if (ownFailed) return fail();
          loadOwn();
        }
      }
      if (!codes.length && own) {
        byOwn = true;
        way = pick.next();
        try {
          codes = onlyBarcodes(await own.read(element, spot, way));
        } catch (error) {
          // The phone's own reader goes on without it.
          if (!phone) throw error;
          own.close();
          own = null;
          ownFailed = true;
        }
        if (codes.length) pick.read(way);
      }
      const now = performance.now();
      if (helper.quietFor(now) >= OWN_READER_AFTER_MS) loadOwn();
      if (stopped || !latest.current.reading) return;
      const number = vote.add(codes, way);
      const held = codes.filter((code) => counter.saw(code, now)).length > 0;
      if (number) {
        if (byOwn) pick.won(way);
        vote.clear();
      }
      if (!number && !held) return;
      helper.read(now);
      setHelp(NO_HELP);
      if (!number || !counter.count(number, now)) return;
      saveScanMemory({ ...(byOwn && { way }), ...(zoom.current && { zoom: zoom.current }) });
      scanLastAgain.current = false;
      latest.current.onCode(number);
    };
    const tick = async () => {
      const startedAt = performance.now();
      const asked = latest.current;
      if (asked.reading && !wasReading) {
        helper.start(startedAt);
        vote.clear();
        if (asked.lastCode && !scanLastAgain.current) counter.hold(asked.lastCode, startedAt);
      }
      wasReading = asked.reading;
      if (latest.current.reading && video.current) await readPicture(video.current);
      const took = performance.now() - startedAt;
      if (!stopped) timer = window.setTimeout(next, Math.max(20, PICTURE_MS - took));
    };
    const next = () => void tick().catch(fail);
    timer = window.setTimeout(next, PICTURE_MS);

    // Twice a second: is it dark or shiny, is nothing read, is it time to rest.
    const look = () => {
      const now = performance.now();
      const asked = latest.current;
      if (helper.shouldRest(now)) {
        stopCamera(stream.current);
        stream.current = null;
        setHelp(NO_HELP);
        setState(asked.reading ? "resting" : "paused");
        return;
      }
      const element = video.current;
      if (!asked.reading || !element || !box.current || !frame.current) {
        setHelp(NO_HELP);
        return;
      }
      const spot = spotInFrame(element, box.current, frame.current);
      const track = stream.current?.getVideoTracks()[0];
      const found = helper.look(now, spot && brightnessOf(element, spot), {
        ...asked.light,
        refused: lightRefused.current,
      });
      setHelp((shown) => (shown.tip === found.tip && shown.type === found.type ? shown : found));
      if (!track) return;
      if (found.turnLightOn)
        void setLight(track, true).then((on) => {
          if (!stopped) setLightState({ has: on, on });
        });
      const wanted = found.zoom === "worked" ? readScanMemory().zoom : found.zoom;
      if (wanted !== null && zoom.current !== null && wanted !== zoom.current)
        void zoomTo(track, wanted).then((now) => {
          if (now !== null) zoom.current = now;
        });
    };
    const lookTimer = window.setInterval(() => {
      try {
        look();
      } catch {
        fail();
      }
    }, LOOK_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.clearInterval(lookTimer);
      own?.close();
    };
  }, [state, counter]);

  // The question was answered after the camera went off: the camera comes back.
  const [shownReading, setShownReading] = useState(reading);
  if (reading !== shownReading) {
    setShownReading(reading);
    if (reading && state === "paused") openAgain();
  }

  // The green frame and check, for a moment after each number.
  const [shownCheck, setShownCheck] = useState(check);
  if (check !== shownCheck) {
    setShownCheck(check);
    setChecking(true);
  }
  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => setChecking(false), CHECK_MS);
    return () => window.clearTimeout(timer);
  }, [checking, shownCheck]);

  // Esc closes the camera, before the page hears it (unless a window of the page is on top).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || latest.current.covered) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      latest.current.onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // The page under the camera does not scroll; its own windows open on top (scanner.css).
  useEffect(() => {
    document.body.classList.add("scanner-open");
    closeButton.current?.focus({ preventScroll: true });
    return () => document.body.classList.remove("scanner-open");
  }, []);

  async function toggleLight() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !light.on;
    lightRefused.current = !next;
    if (await setLight(track, next)) setLightState({ has: true, on: next });
  }

  const problem = state === "denied" || state === "busy" ? state : null;
  const live = state === "live";
  const tone = unknown ? "new" : checking ? "found" : "aim";
  const typing = live && reading && help.type;
  const message =
    state === "opening" && slow
      ? ASK_TEXT
      : live && !unknown && !(typing && children)
        ? (help.tip ?? hint)
        : null;
  const lastSentence =
    purpose === "form"
      ? "You can still type the number."
      : "You can still type the number in the search box.";
  const classes = [
    "scan-camera",
    purpose === "form" && "is-form",
    problem && "is-blocked",
    children && "has-sheet",
    typing && "asks-to-type",
  ];
  return (
    <div
      className={classes.filter(Boolean).join(" ")}
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanCameraTitle"
      data-camera={state}
    >
      {!problem && !isResting(state) && (
        <>
          <video
            ref={video}
            className="scan-video"
            playsInline
            muted
            autoPlay
            disablePictureInPicture
            aria-hidden="true"
          />
          <div className="scan-view" aria-hidden="true">
            <div className="scan-frame" ref={frame} data-tone={tone}>
              {CORNERS.map((corner) => (
                <svg key={corner} className={`scan-corner is-${corner}`} viewBox="0 0 44 44">
                  <path d="M3 41V19Q3 3 19 3H41" />
                </svg>
              ))}
              {tone === "aim" && live && reading && <span className="scan-line" />}
              {checking && (
                <span className="scan-check" data-scan-check="">
                  <Icon name="check" size={40} strokeWidth={3} />
                </span>
              )}
            </div>
          </div>
          {message && (
            <p className="scan-hint" role="status">
              <span>{message}</span>
            </p>
          )}
          {typing && (
            <button type="button" className="scan-type" onClick={onType}>
              TYPE THE NUMBER
            </button>
          )}
        </>
      )}
      <div className="scan-top">
        <h2 id="scanCameraTitle">Scan a barcode</h2>
        {live && light.has && (
          <button
            type="button"
            className={`scan-light${light.on ? " is-on" : ""}`}
            aria-pressed={light.on}
            onClick={() => void toggleLight()}
          >
            <Icon name="light" size={20} />
            LIGHT
          </button>
        )}
        <button
          ref={closeButton}
          type="button"
          className="scan-close"
          aria-label="Close the camera"
          onClick={onClose}
        >
          <Icon name="close" size={22} strokeWidth={2.4} />
        </button>
      </div>
      {state === "resting" && (
        <button
          type="button"
          className="scan-primary scan-again"
          onClick={() => {
            startSound();
            scanLastAgain.current = true;
            openAgain();
          }}
        >
          <Icon name="scan" size={26} />
          TAP TO SCAN AGAIN
        </button>
      )}
      {problem && (
        <>
          <div className="scan-blocked" role="alert">
            <Icon name="noCamera" size={56} strokeWidth={1.6} />
            <h3>Merx can&apos;t use the camera</h3>
            <p>
              {problem === "denied"
                ? "Allow the camera for Merx in your phone's settings, then try again."
                : "Close other apps that use the camera, then try again."}{" "}
              {lastSentence}
            </p>
          </div>
          <div className="scan-blocked-actions">
            <button type="button" className="scan-primary" onClick={openAgain}>
              TRY AGAIN
            </button>
            <button type="button" className="scan-secondary is-on-dark" onClick={onClose}>
              CLOSE
            </button>
          </div>
        </>
      )}
      {!problem && state !== "resting" && children}
    </div>
  );
}

const isResting = (state: CameraState) => state === "resting" || state === "paused";
