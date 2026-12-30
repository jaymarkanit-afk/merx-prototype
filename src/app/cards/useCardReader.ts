// The old card readers, loaded as they are (js/nfc.js and js/usb-reader.js), so the React app reads
// cards exactly as the old app does. The plan says to wrap them, not rewrite them.
import "./globals";
import "../../../js/nfc.js";
import "../../../js/usb-reader.js";
import { useEffect, useLayoutEffect, useRef } from "react";
import { normalizeCardCode, type SukiCustomer } from "../../domain/suki";

export type CardTap = (code: string, customer: SukiCustomer | null) => void;

/** The customers holding this USB card code: the old cardOwners(). */
export function cardOwners(customers: SukiCustomer[], code: string): SukiCustomer[] {
  const cardCode = normalizeCardCode(code);
  if (!cardCode) return [];
  return customers.filter((customer) => customer.cardCode === cardCode);
}

/**
 * Lets the open page hear cards. `onCard` gets a USB tap of a known card (or any card while
 * `cardMode` says the page is waiting), with its customer. Without a page listening, the old file
 * shows "Card read. Open Checkout or Suki Rewards to use it." and keeps the digits out of fields.
 */
export function useCardReader(
  customers: SukiCustomer[],
  onCard: CardTap | null,
  cardMode: () => boolean = () => false,
) {
  const tap = useRef(onCard);
  const mode = useRef(cardMode);
  const list = useRef(customers);
  // Before the page can be seen, so a tap never meets the previous customer list.
  useLayoutEffect(() => {
    tap.current = onCard;
    mode.current = cardMode;
    list.current = customers;
  });
  useEffect(() => {
    const reader = window.miniMartCardReader;
    window.miniMartSukiStore = {
      findByCardCode: (code) => {
        const owners = cardOwners(list.current, code);
        return owners.length === 1 ? (owners[0] ?? null) : null;
      },
      isAmbiguousCard: (code) => cardOwners(list.current, code).length > 1,
    };
    reader.onCard((code, owner) =>
      tap.current?.(
        code,
        owner ? (list.current.find((customer) => customer.id === owner.id) ?? null) : null,
      ),
    );
    reader.setCardMode(() => mode.current());
    return () => {
      reader.onCard(null);
      reader.setCardMode(() => false);
      reader.cancelCapture();
    };
  }, []);
  return {
    nfc: window.isNfcSupported(),
    reader: window.miniMartCardReader,
    scanNfc: window.scanNfcCard,
  };
}
