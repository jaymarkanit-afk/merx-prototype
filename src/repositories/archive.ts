import type { ReadResult } from "./types";

export type ArchiveKind = "customer" | "product" | "category";
export type ArchivedItem = {
  kind: ArchiveKind;
  id: string;
  name: string;
  /** A Suki's phone, or a product's category. */
  detail: string;
  archivedAt: string;
};
export type ArchiveData = {
  customers: ArchivedItem[];
  products: ArchivedItem[];
  categories: ArchivedItem[];
};
/** What Delete permanently did: gone for real, or kept so past sales stay right. */
export type DeleteOutcome = "deleted" | "anonymized" | "hidden";

/**
 * Settings, Archive. Owners only.
 * - list(): everything archived that can still come back, newest first.
 * - restore(): a Suki comes back with 0 points; a product brings its archived category back.
 * - deleteForever(): needs the item's name typed; see DeleteOutcome.
 * - findArchived(): an archived item with this name (any capitals or spaces), if there is one.
 */
export interface ArchiveRepository {
  list(): Promise<ReadResult<ArchiveData>>;
  restore(kind: ArchiveKind, id: string): Promise<ReadResult<{ categoryRestored: boolean }>>;
  deleteForever(
    kind: ArchiveKind,
    id: string,
    confirmName: string,
  ): Promise<ReadResult<DeleteOutcome>>;
  findArchived(kind: ArchiveKind, name: string): Promise<ReadResult<ArchivedItem | null>>;
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
