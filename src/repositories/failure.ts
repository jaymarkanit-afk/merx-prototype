import type { Failure, FailureReason } from "./types";

// The message a screen shows for each reason, unless a version gives a more exact one.
const MESSAGES: Record<FailureReason, string> = {
  quota:
    "Browser storage is full, so this was not saved. Download a backup, then archive old sales in Settings, Data & Backup.",
  unavailable: "Could not save. Browser storage is unavailable or blocked.",
  damaged: "Saved data could not be read, so it was left as it is and nothing was saved.",
  "not-found": "That record was not found.",
  "not-allowed": "You are not allowed to do this. Ask the owner.",
  rejected: "This was not saved because something in it is not allowed.",
  offline: "No connection. Try again when you are online.",
  server: "The server could not do this. Try again.",
  unknown: "Could not save. Please try again and check your browser storage settings.",
};

export function failure(reason: FailureReason, message = MESSAGES[reason]): Failure {
  return { ok: false, reason, message };
}
