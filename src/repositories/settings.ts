import type { DateFormat } from "../domain/dates";
import type { ImportSection } from "../domain/oldAppImport";
import type { ReadResult, Subscribe, WriteResult } from "./types";

/** The store's settings, shared by every register. In the old app's names. */
/**
 * What importOldProducts() did, or would do. `over`: the file would go over the store's product
 * limit, so nothing came in; `added` is then how many new products it has and `left` how many fit.
 */
export type ProductsImport = {
  categories: ImportSectionResult;
  products: ImportSectionResult;
  over: { limit: number; added: number; left: number } | null;
};

/** What one importOldApp() call did, or would do when it was a preview. */
export type ImportSectionResult = {
  section: ImportSection;
  added: number;
  existing: number;
  skipped: number;
  warnings: { key: string; message: string }[];
};

/**
 * The store's settings, shared by every register. The store's name and logo are not here: they
 * come only from src/config/store.ts, and nobody can change them in the app.
 */
export type StoreSettings = {
  address: string;
  contactNumber: string;
  receiptFooter: string;
  timezone: string;
  lowStockThreshold: number;
  blockOutOfStockSales: boolean;
  sukiEnabled: boolean;
  sukiPesosPerPoint: number;
  sukiPesoValue: number;
  sukiMinPointsToRedeem: number;
  sukiPointsExpiry: "none" | "days";
  sukiPointsExpiryDays: number;
  /** How the date at the top of every page reads. */
  dateFormat: DateFormat;
};

/**
 * Settings kept on this device: the register it sells on (and that register's name, for the top
 * of the page) and light or dark mode.
 */
export type DeviceSettings = {
  registerName: string;
  /** The register this device sells on, chosen at its first shift. "" until then. */
  registerId: string;
  theme: "light" | "dark";
  /** "Scan with the camera" (2026-12-25): there only when it is on. Off for everyone at first. */
  cameraScanner?: boolean;
};

export type SettingsCategory = {
  id: string;
  name: string;
  iconId: string;
  /** Products on sale in this category. */
  products: number;
};

export type SettingsData = {
  store: StoreSettings;
  device: DeviceSettings;
  /** In the store's order. */
  categories: SettingsCategory[];
};

/** What the top of every page shows. */
export type Brand = {
  timezone: string;
  dateFormat: DateFormat;
} & DeviceSettings;

/** The old app's defaultSettings. */
export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  address: "",
  contactNumber: "",
  receiptFooter: "Salamat, balik po!",
  timezone: "Asia/Manila",
  lowStockThreshold: 10,
  blockOutOfStockSales: true,
  sukiEnabled: true,
  sukiPesosPerPoint: 20,
  sukiPesoValue: 1,
  sukiMinPointsToRedeem: 10,
  sukiPointsExpiry: "none",
  sukiPointsExpiryDays: 90,
  dateFormat: "short",
};

export const DEFAULT_DEVICE_SETTINGS: DeviceSettings = {
  registerName: "REGISTER 01",
  registerId: "",
  theme: "light",
};

/** The old isValidLogoDataUrl: only a PNG, JPEG or WebP picture kept in the settings. */
export function isValidLogoDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  );
}

/** Device settings from whatever is stored, with anything missing or wrong set to its default. */
export function normalizeDeviceSettings(raw: Record<string, unknown> = {}): DeviceSettings {
  const registerName =
    typeof raw.registerName === "string" && raw.registerName.trim() ? raw.registerName : "";
  return {
    registerName: registerName || DEFAULT_DEVICE_SETTINGS.registerName,
    registerId: typeof raw.registerId === "string" ? raw.registerId : "",
    theme: raw.theme === "dark" ? "dark" : "light",
    ...(raw.cameraScanner === true ? { cameraScanner: true } : {}),
  };
}

/**
 * Settings. Every version keeps these meanings:
 * - load() gives the store's settings, this device's settings and the categories with how many
 *   products are in each.
 * - brand() gives what the top of every page shows.
 * - device() gives this device's own settings at once, also without internet.
 * - saveStore() changes the store's settings; the category calls change categories. Owners only.
 * - saveDevice() changes this device's settings. Anyone signed in on this device may.
 * - deleteCategory() first moves the category's products to `moveTo`, then takes the category
 *   away. Its products' past sales keep the name they were sold under.
 * - subscribe() hears changes made on this page, so the top of the page can follow them.
 */
export interface SettingsRepository {
  load(): Promise<ReadResult<SettingsData>>;
  brand(): Promise<ReadResult<Brand>>;
  device(): DeviceSettings;
  saveStore(changes: Partial<StoreSettings>): Promise<WriteResult>;
  saveDevice(changes: Partial<DeviceSettings>): Promise<WriteResult>;
  renameCategory(id: string, name: string): Promise<WriteResult>;
  setCategoryIcon(id: string, iconId: string): Promise<WriteResult>;
  /** Every category's id, in the new order. */
  reorderCategories(ids: string[]): Promise<WriteResult>;
  deleteCategory(id: string, moveTo: string | null): Promise<WriteResult>;
  /** Renames a register, such as the one this device sells on. Owners only. */
  renameRegister(id: string, name: string): Promise<WriteResult>;
  /**
   * Imports rows from the old app's backup into this store (owners only). With dryRun, it
   * does the import and undoes it, so the counts are a true preview. Safe to repeat.
   */
  importOldApp(
    section: ImportSection,
    rows: unknown[],
    dryRun: boolean,
  ): Promise<ReadResult<ImportSectionResult>>;
  /**
   * A backup's categories and products in one step: all of them, or none when they would go over
   * the product limit. null when there is no limit: use importOldApp().
   */
  importOldProducts(
    categories: unknown[],
    products: unknown[],
    dryRun: boolean,
  ): Promise<ReadResult<ProductsImport | null>>;
  subscribe: Subscribe;
}

/** Listeners for changes made in this tab. */
export function createNotifier() {
  const listeners = new Set<() => void>();
  return {
    notify() {
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
