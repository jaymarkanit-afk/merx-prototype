import { STORAGE_KEYS } from "../keys";
import type {
  CheckoutDevice,
  CheckoutDraft,
  HeldCart,
} from "../checkout";
import {
  onKeysChanged,
  readJson,
  removeKey,
  writeJson,
  type KeyValueStorage,
} from "./browserStore";

const DRAFT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** The old validDraft(). */
function validDraft(value: unknown): value is CheckoutDraft {
  const draft = value as Partial<CheckoutDraft> | null;
  return (
    draft?.version === 1 &&
    typeof draft.updatedAt === "string" &&
    Array.isArray(draft.items) &&
    draft.items.every(
      (item) =>
        item &&
        typeof item.name === "string" &&
        Number.isFinite(Number(item.quantity)) &&
        Number(item.quantity) > 0 &&
        typeof item.unit === "string" &&
        typeof item.amountMode === "boolean",
    )
  );
}

/**
 * The cart draft, held carts, favorites and recent products, on this device.
 */
export function createCheckoutDevice(storage: KeyValueStorage): CheckoutDevice {
  const list = (key: string): unknown[] => {
    const raw = readJson(storage, key);
    return raw.status === "ok" && Array.isArray(raw.value) ? raw.value : [];
  };
  const remove = (key: string) => removeKey(storage, key);
  const listKey = (name: "favorites" | "recent") =>
    name === "favorites" ? STORAGE_KEYS.favoriteProducts : STORAGE_KEYS.recentProducts;
  return {
    readDraft() {
      const raw = readJson(storage, STORAGE_KEYS.checkoutDraft);
      if (raw.status !== "ok" || !validDraft(raw.value)) return null;
      const updatedAt = new Date(raw.value.updatedAt).getTime();
      // A draft older than a day is dropped, as the old app does.
      if (!Number.isFinite(updatedAt) || Date.now() - updatedAt > DRAFT_MAX_AGE_MS) {
        remove(STORAGE_KEYS.checkoutDraft);
        return null;
      }
      return raw.value;
    },
    saveDraft(draft) {
      return draft
        ? writeJson(storage, STORAGE_KEYS.checkoutDraft, draft)
        : remove(STORAGE_KEYS.checkoutDraft);
    },
    readHeld() {
      return list(STORAGE_KEYS.heldCarts).filter(
        (cart): cart is HeldCart => Boolean(cart) && Array.isArray((cart as HeldCart).items),
      );
    },
    saveHeld(carts) {
      return writeJson(storage, STORAGE_KEYS.heldCarts, carts);
    },
    readList(name) {
      return list(listKey(name)).filter((id): id is string => typeof id === "string");
    },
    saveList(name, ids) {
      return writeJson(storage, listKey(name), ids);
    },
    onDraftChanged(listener) {
      return onKeysChanged([STORAGE_KEYS.checkoutDraft], listener);
    },
  };
}
