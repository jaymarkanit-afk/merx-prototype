import type { ArchiveRepository } from "./archive";
import type { AuthRepository } from "./auth";
import type { CheckoutRepository } from "./checkout";
import type { InventoryRepository } from "./inventory";
import type { ReportsRepository } from "./reports";
import type { SettingsRepository } from "./settings";
import type { StaffRepository } from "./staff";
import type { SukiRepository } from "./suki";

export type { AuthRepository, AuthState, Role, SignedInUser } from "./auth";
export type { AccessRequest, StaffMember, StaffRepository } from "./staff";
export type { ReportData, ReportsRepository } from "./reports";
export type { NewSuki, SukiData, SukiRepository } from "./suki";
export type {
  InventoryCategory,
  InventoryData,
  InventoryProduct,
  InventoryRepository,
  StockHistoryEntry,
  StockReason,
} from "./inventory";
export type {
  Brand,
  DeviceSettings,
  SettingsCategory,
  SettingsData,
  SettingsRepository,
  StoreSettings,
} from "./settings";
export { DEFAULT_DEVICE_SETTINGS, DEFAULT_STORE_SETTINGS } from "./settings";
export type {
  CheckoutData,
  CheckoutDraft,
  CheckoutProduct,
  CheckoutRepository,
  CheckoutShift,
  HeldCart,
  NewSale,
  OfflineReviewSale,
  Register,
} from "./checkout";
export type { Failure, FailureReason, ReadResult, WriteResult } from "./types";
export type {
  ArchiveData,
  ArchiveKind,
  ArchiveRepository,
  ArchivedItem,
  DeleteOutcome,
} from "./archive";
export { STORAGE_KEYS } from "./keys";

/** Every repository the screens use. The demo builds them in demo/demoRepositories.ts. */
export interface Repositories {
  auth: AuthRepository;
  staff: StaffRepository;
  reports: ReportsRepository;
  suki: SukiRepository;
  inventory: InventoryRepository;
  settings: SettingsRepository;
  checkout: CheckoutRepository;
  archive: ArchiveRepository;
}
