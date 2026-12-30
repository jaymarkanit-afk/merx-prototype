import type { NewSale } from "../repositories";

type OfflineStatus = {
  online: boolean;
  queue: { sale: NewSale; createdAt: string; status: "waiting" | "failed"; lastError: string | null }[];
  syncing: boolean;
  error: string | null;
  markOffline: () => void;
};

// The real app keeps sales while there is no internet. The demo never needs the internet, so it
// is always "online" and nothing waits.
const ALWAYS_ONLINE: OfflineStatus = {
  online: true,
  queue: [],
  syncing: false,
  error: null,
  markOffline: () => undefined,
};

export const useOfflineStatus = (): OfflineStatus => ALWAYS_ONLINE;
