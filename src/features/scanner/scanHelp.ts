// Help while nothing is read (decided 2026-12-25): what to say under the frame, when to turn the light on,
// which zoom to try, when to offer typing, and when to rest. Asked twice a second.
import type { Brightness } from "./frame";

export const DARK_LIGHT_ON = "It's dark, so the light is on.";
export const DARK_NO_LIGHT = "It's dark. Move to a brighter spot.";
export const TOO_SHINY = "Too shiny. Tilt it a little.";
export const TURNS = ["Move it a little closer.", "Move it back a little.", "Hold it still."];
const ZOOMS = [2, 3, 1];

const DARK_BELOW = 45;
const DARK_MS = 1000;
const LIGHT_TIP_MS = 3000;
const SHINY_ABOVE = 0.08;
const SHINY_MS = 2000;
const TURNS_AFTER_MS = 4000;
const TURN_MS = 3000;
const TYPE_AFTER_MS = 10_000;
const REST_AFTER_MS = 60_000;

export type Light = {
  has: boolean;
  on: boolean;
  /** The person turned it off: it stays off until the camera is opened again. */
  refused: boolean;
};
export type Help = {
  /** What to say under the frame instead of the usual line. */
  tip: string | null;
  /** Offer TYPE THE NUMBER. */
  type: boolean;
  turnLightOn: boolean;
  /** Try this zoom now, or go back to the one that worked last ("worked"). */
  zoom: number | "worked" | null;
};
export const NO_HELP: Help = { tip: null, type: false, turnLightOn: false, zoom: null };

export class ScanHelp {
  private lastRead: number;
  private darkSince: number | null = null;
  private lightTipUntil = 0;
  /** The turn showing now, and how many came before it since the camera opened. */
  private slot = -1;
  private turns = -1;
  /** The zooms are tried only before the first read after the camera opens, and only one round. */
  private zoomTurn = 0;
  private zoomDone = false;

  constructor(now: number) {
    this.lastRead = now;
  }

  /** Reading starts (again). */
  start(now: number) {
    this.lastRead = now;
    this.slot = -1;
  }

  /** A barcode was read. The zoom stays as it is now until the camera is opened again. */
  read(now: number) {
    this.start(now);
    this.zoomDone = true;
  }

  /** How long nothing was read, in ms. */
  quietFor(now: number) {
    return now - this.lastRead;
  }

  /** 1 minute without a barcode: time to turn the camera off. */
  shouldRest(now: number) {
    return this.quietFor(now) >= REST_AFTER_MS;
  }

  look(now: number, seen: Brightness | null, light: Light): Help {
    const quiet = this.quietFor(now);
    if (seen && seen.average < DARK_BELOW) this.darkSince ??= now;
    else this.darkSince = null;
    const dark = this.darkSince !== null && now - this.darkSince >= DARK_MS;
    const turnLightOn = dark && light.has && !light.on && !light.refused;
    if (turnLightOn) this.lightTipUntil = now + LIGHT_TIP_MS;

    let zoom: Help["zoom"] = null;
    if (quiet >= TURNS_AFTER_MS) {
      const slot = Math.floor((quiet - TURNS_AFTER_MS) / TURN_MS);
      if (slot !== this.slot) {
        this.slot = slot;
        this.turns++;
        if (!this.zoomDone) {
          zoom = ZOOMS[this.zoomTurn++] ?? "worked";
          this.zoomDone = zoom === "worked";
        }
      }
    }

    const type = quiet >= TYPE_AFTER_MS;
    let tip: string | null = null;
    if (type) tip = null;
    else if (now < this.lightTipUntil && (light.on || turnLightOn)) tip = DARK_LIGHT_ON;
    else if (dark && !light.on) tip = DARK_NO_LIGHT;
    else if (seen && seen.shiny > SHINY_ABOVE && quiet >= SHINY_MS) tip = TOO_SHINY;
    else if (quiet >= TURNS_AFTER_MS) tip = TURNS[this.turns % TURNS.length] ?? null;
    return { tip, type, turnLightOn, zoom };
  }
}
