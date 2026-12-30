import type { SukiCustomer, SukiSettings } from "../domain/suki";
import type { ReadResult, Subscribe, WriteResult } from "./types";

export type SukiData = { customers: SukiCustomer[]; settings: SukiSettings };
export type CardKind = "usb" | "nfc";
export type NewSuki = {
  id: string;
  name: string;
  phone: string;
  joined: string;
  /** Cards read while signing the customer up. */
  cards?: { code: string; kind: CardKind }[];
};

/**
 * Suki customers. Every version keeps these meanings:
 * - load() gives every customer this person may see, in the old app's shape, with their cards and
 *   points history (oldest first). An archived or removed (erased) customer is left out.
 * - add() signs up a customer with no points. Any staff member may.
 * - addCard() gives a customer a card of a kind they have none of. Any staff member may. A card
 *   that belongs to someone else is refused.
 * - removeCard() takes a card off a customer; archive() moves a customer to Settings, Archive,
 *   keeping their details, cards and sales. Both are owners only.
 */
export interface SukiRepository {
  load(): Promise<ReadResult<SukiData>>;
  add(customer: NewSuki): Promise<WriteResult>;
  addCard(customerId: string, code: string, kind: CardKind): Promise<WriteResult>;
  removeCard(customerId: string, kind: CardKind): Promise<WriteResult>;
  archive(customerId: string): Promise<WriteResult>;
  subscribe: Subscribe;
}
