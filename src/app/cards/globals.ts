// What the old card reader files read from window, set before they load. Their only other need,
// a way to find a customer by card, is set by useCardReader for the page that is open.
import { normalizeCardCode } from "../../domain/suki";

export type OldSukiStore = {
  findByCardCode(code: string): { id: string; name: string } | null;
  isAmbiguousCard(code: string): boolean;
};

export type CardReader = {
  onCard(handler: ((code: string, owner: { id: string } | null) => void) | null): void;
  setCardMode(check: () => boolean): void;
  capture(): Promise<string | null>;
  arm(): Promise<string | null>;
  cancelCapture(): void;
  onStatus(listener: (status: { working: boolean; title: string; help: string }) => void): void;
};

declare global {
  interface Window {
    normalizeCardCode: (value: unknown) => string;
    miniMartSukiStore?: OldSukiStore;
    miniMartCardReader: CardReader;
    isNfcSupported: () => boolean;
    scanNfcCard: (
      onCard: (nfcId: string) => void,
      onError?: (message: string) => void,
    ) => Promise<void>;
    showNfcToast?: (message: string) => void;
  }
}

window.normalizeCardCode = normalizeCardCode;
window.miniMartSukiStore ??= { findByCardCode: () => null, isAmbiguousCard: () => false };
