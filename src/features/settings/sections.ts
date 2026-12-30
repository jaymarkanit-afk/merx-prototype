// The parts of Settings, each a page of its own at /settings/<slug>, in the order of the list.

import type { IconName } from "../../app/icons";

export type SectionKey =
  "store" | "inventory" | "categories" | "suki" | "data" | "archive" | "appearance";

export type Section = {
  key: SectionKey;
  /** The page's address: /settings/<slug>. */
  slug: string;
  /** The id of the page's element, the same as the old tab panel's. */
  panel: string;
  title: string;
  /** The short line under the name in the list: what is really on the page. */
  line: string;
  /** The line under the page's title. */
  about: string;
  /** More words the search finds, besides the name, the line and everything on the page. */
  words: string;
  /** Its icon, from the icons the app's menu uses too. */
  icon: IconName;
};

export const SECTIONS: Section[] = [
  {
    key: "store",
    slug: "store",
    panel: "storeInfoSection",
    title: "Store info",
    line: "Address, receipt and store code",
    about: "The details of your store and what prints on receipts.",
    words: "store shop details register",
    icon: "store",
  },
  {
    key: "inventory",
    slug: "inventory",
    panel: "inventoryRulesSection",
    title: "Inventory",
    line: "Low stock and out-of-stock sales",
    about: "How Merx watches your stock.",
    words: "inventory rules stock",
    icon: "inventory",
  },
  {
    key: "categories",
    slug: "categories",
    panel: "categorySection",
    title: "Categories",
    line: "Names, icons and order",
    about: "The groups your products are in.",
    words: "category categories groups",
    icon: "categories",
  },
  {
    key: "suki",
    slug: "suki",
    panel: "sukiSettingsSection",
    title: "Suki Rewards",
    line: "Points, expiry and card readers",
    about: "How your suki earn and use points.",
    words: "suki rewards points card reader nfc usb loyalty",
    icon: "suki",
  },
  {
    key: "data",
    slug: "data",
    panel: "backupSection",
    title: "Data & Backup",
    line: "Export and import",
    about: "Keep a copy of your data, or bring data in.",
    words: "data backup export download excel pdf import",
    icon: "data",
  },
  {
    key: "archive",
    slug: "archive",
    panel: "archiveSection",
    title: "Archive",
    line: "Bring back what you archived",
    about:
      "Archived Sukis, products and categories are hidden everywhere else. Restore one to bring it back, or delete it permanently.",
    words: "archive archived restore delete",
    icon: "archive",
  },
  {
    key: "appearance",
    slug: "appearance",
    panel: "appearanceSection",
    title: "Appearance",
    line: "Light or dark",
    about: "How Merx looks on this device.",
    words: "appearance theme light dark mode device",
    icon: "appearance",
  },
];

export const GROUPS: { title: string; keys: SectionKey[] }[] = [
  { title: "Your store", keys: ["store", "inventory", "categories"] },
  { title: "Customers", keys: ["suki"] },
  { title: "Your data", keys: ["data", "archive"] },
  { title: "This device", keys: ["appearance"] },
];

export const SETTINGS_PATH = "/settings";
export const sectionPath = (key: SectionKey) =>
  `${SETTINGS_PATH}/${SECTIONS.find((section) => section.key === key)?.slug ?? ""}`;

/** /settings opens Store info on a laptop; on a phone it shows the list. */
export const DEFAULT_SECTION: SectionKey = "store";

/**
 * What an address inside Settings shows: "list" for /settings itself, a section for its page, and
 * null for an address Settings doesn't have (it goes to /settings).
 */
export function sectionAt(pathname: string): SectionKey | "list" | null {
  const rest = pathname.replace(/\/+$/, "");
  if (rest === SETTINGS_PATH) return "list";
  if (!rest.startsWith(`${SETTINGS_PATH}/`)) return null;
  const slug = rest.slice(SETTINGS_PATH.length + 1);
  return SECTIONS.find((section) => section.slug === slug)?.key ?? null;
}

/** Phones and small tablets show the list or one page; from 900 px both are side by side. */
export const PHONE_QUERY = "(max-width: 899px)";
export const isPhoneLayout = () =>
  typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
