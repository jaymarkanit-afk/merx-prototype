import settingsCss from "../../../css/settings.css?inline";
import pagesCss from "./settingsPages.css?inline";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { AppShell } from "../../app/AppShell";
import { useScannerDevice } from "../../app/cameraScanner";
import { ConfirmDialog, type ConfirmQuestion } from "../../app/ConfirmDialog";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import { formatStoreDate } from "../../domain/dates";
import {
  DEFAULT_DEVICE_SETTINGS,
  DEFAULT_STORE_SETTINGS,
  type ReadResult,
  type SettingsData,
} from "../../repositories";
import { iconUrl } from "../inventory/icons";
import { ArchivePanel } from "./ArchivePanel";
import { CategoryManager } from "./CategoryManager";
import { DeviceStatus } from "./DeviceStatus";
import { STORE } from "../../config/store";
import { ExportPanel } from "./ExportPanel";
import { ImportPanel } from "./ImportPanel";
import { SaveBar, type SaveStatus } from "./SaveBar";
import {
  DEFAULT_SECTION,
  isPhoneLayout,
  PHONE_QUERY,
  SECTIONS,
  SETTINGS_PATH,
  sectionAt,
  sectionPath,
  type Section,
  type SectionKey,
} from "./sections";
import { Chevron } from "../../app/icons";
import { SettingsList } from "./SettingsList";
import { StoreCodePanel } from "./StoreCodePanel";
import { useLeaveGuard } from "./useLeaveGuard";
import { categoryCount, plural } from "./words";

type StoreForm = {
  address: string;
  contactNumber: string;
  registerName: string;
  receiptFooter: string;
  timezone: string;
  dateFormat: string;
};
type RulesForm = { lowStockThreshold: string; blockOutOfStockSales: boolean };
/** What the search finds Appearance by, besides its own words, where the camera scanner shows. */
const SCANNER_WORDS = "camera scan scanner barcode";
const ABOUT_THIS_DEVICE = "How Merx looks and works on this device.";
const NO_STATUS: SaveStatus = { text: "", error: false };
type SukiForm = {
  sukiEnabled: boolean;
  sukiPesosPerPoint: string;
  sukiPesoValue: string;
  sukiMinPointsToRedeem: string;
  sukiPointsExpiry: string;
  sukiPointsExpiryDays: string;
};

function storeForm(data: SettingsData): StoreForm {
  return {
    address: data.store.address,
    contactNumber: data.store.contactNumber,
    registerName: data.device.registerName,
    receiptFooter: data.store.receiptFooter,
    timezone: data.store.timezone,
    dateFormat: data.store.dateFormat,
  };
}
const rulesForm = (data: SettingsData): RulesForm => ({
  lowStockThreshold: String(data.store.lowStockThreshold),
  blockOutOfStockSales: data.store.blockOutOfStockSales,
});
const sukiForm = (data: SettingsData): SukiForm => ({
  sukiEnabled: data.store.sukiEnabled,
  sukiPesosPerPoint: String(data.store.sukiPesosPerPoint),
  sukiPesoValue: String(data.store.sukiPesoValue),
  sukiMinPointsToRedeem: String(data.store.sukiMinPointsToRedeem),
  sukiPointsExpiry: data.store.sukiPointsExpiry,
  sukiPointsExpiryDays: String(data.store.sukiPointsExpiryDays),
});

// Only settings change. Suki rules decide what stored points are worth, so that is said.
const RESET_SECTION: Record<"store" | "inventory" | "suki", ConfirmQuestion> = {
  store: {
    title: "Reset Store Info to defaults?",
    message:
      "The address, contact number, receipt footer, timezone and date format go back to their defaults. A register keeps its name.",
    details: "Products, sales and customers are not touched.",
  },
  inventory: {
    title: "Reset Inventory Rules to defaults?",
    message: "The low-stock threshold and the out-of-stock sales rule go back to their defaults.",
    details: "Products, stock and sales are not touched.",
  },
  suki: {
    title: "Reset Suki Rewards to defaults?",
    message:
      "Suki on or off, pesos per point, peso value, the redeem minimum and point expiry go back to their defaults.",
    details:
      "Customers and their stored points are not touched, but what a point is worth and whether points expire will follow the defaults.",
  },
};

const SECTION = Object.fromEntries(SECTIONS.map((section) => [section.key, section])) as Record<
  SectionKey,
  Section
>;

// Where the list was scrolled on a phone, so coming back to it keeps the place.
let listScroll = 0;
function scrollPageTo(top: number) {
  // Not window.scrollTo: the test browser (jsdom) complains about it.
  (document.scrollingElement ?? document.documentElement).scrollTop = top;
}

/** Whether the screen is a phone's: the list or one page, not both. Follows a turn or resize. */
function usePhoneLayout() {
  const [phone, setPhone] = useState(isPhoneLayout);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(PHONE_QUERY);
    const change = () => setPhone(query.matches);
    query.addEventListener?.("change", change);
    return () => query.removeEventListener?.("change", change);
  }, []);
  return phone;
}

function FieldError({ id, text }: { id: string; text: string | undefined }) {
  return (
    <span className="field-error" id={id}>
      {text ?? ""}
    </span>
  );
}

function SelectWrap({ children }: { children: ReactNode }) {
  return <span className="settings-select-wrap">{children}</span>;
}

/** One part of Settings: its page, with "< Settings" on phones, its title and its line. */
function SectionPage({
  section,
  about,
  shown,
  onBack,
  children,
}: {
  section: Section;
  /** Instead of the section's own line, when this device shows more on the page. */
  about?: string | undefined;
  shown: boolean;
  onBack: () => void;
  children: ReactNode;
}) {
  return (
    <section
      className="st-section"
      id={section.panel}
      aria-labelledby={`${section.panel}Title`}
      hidden={!shown}
    >
      <button className="st-back" type="button" aria-label="Back to Settings" onClick={onBack}>
        <Chevron back className="st-back-arrow" />
        Settings
      </button>
      {/* Not a <header>: the app's styles make every header the menu. */}
      <div className="st-head">
        <h2 id={`${section.panel}Title`} tabIndex={-1}>
          {section.title}
        </h2>
        <p>{about ?? section.about}</p>
      </div>
      {children}
    </section>
  );
}

export function SettingsPage() {
  usePageStyle("settings-page", settingsCss);
  usePageStyle("settings-pages", pagesCss);
  const { settings } = useRepositories();
  const { canScan } = useScannerDevice();
  const location = useLocation();
  const navigate = useNavigate();
  const phone = usePhoneLayout();
  const place = sectionAt(location.pathname);
  const atList = place === "list";
  const active: SectionKey = place === null || place === "list" ? DEFAULT_SECTION : place;
  const root = useRef<HTMLDivElement>(null);

  const [data, setData] = useState<SettingsData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<SectionKey[] | null>(null);
  const [managing, setManaging] = useState(false);
  const [question, setQuestion] = useState<{
    question: ConfirmQuestion;
    answer: (confirmed: boolean) => void;
  } | null>(null);

  const [store, setStore] = useState<StoreForm | null>(null);
  const [savedStore, setSavedStore] = useState("");
  const [storeErrors, setStoreErrors] = useState<Record<string, string>>({});
  const [storeStatus, setStoreStatus] = useState<SaveStatus>(NO_STATUS);

  const [rules, setRules] = useState<RulesForm | null>(null);
  const [savedRules, setSavedRules] = useState("");
  const [rulesError, setRulesError] = useState("");
  const [rulesStatus, setRulesStatus] = useState<SaveStatus>(NO_STATUS);

  const [suki, setSuki] = useState<SukiForm | null>(null);
  const [savedSuki, setSavedSuki] = useState("");
  const [sukiErrors, setSukiErrors] = useState<Record<string, string>>({});
  const [sukiStatus, setSukiStatus] = useState<SaveStatus>(NO_STATUS);

  const manageButton = useRef<HTMLButtonElement>(null);

  const fillStore = useCallback((next: SettingsData) => {
    const form = storeForm(next);
    setStore(form);
    setSavedStore(JSON.stringify(form));
  }, []);
  const fillRules = useCallback((next: SettingsData) => {
    setRules(rulesForm(next));
    setSavedRules(JSON.stringify(rulesForm(next)));
  }, []);
  const fillSuki = useCallback((next: SettingsData) => {
    setSuki(sukiForm(next));
    setSavedSuki(JSON.stringify(sukiForm(next)));
  }, []);

  const apply = useCallback((result: ReadResult<SettingsData>) => {
    if (result.ok) {
      setData(result.value);
      setMessage(null);
    } else setMessage(result.message);
    return result;
  }, []);
  const reload = useCallback(async () => {
    apply(await settings.load());
  }, [settings, apply]);

  useEffect(() => {
    let live = true;
    void settings.load().then((result) => {
      if (!live) return;
      apply(result);
      if (result.ok) {
        fillStore(result.value);
        fillRules(result.value);
        fillSuki(result.value);
      }
    });
    return () => {
      live = false;
    };
  }, [settings, apply, fillStore, fillRules, fillSuki]);

  const storeDirty = store !== null && JSON.stringify(store) !== savedStore;
  const rulesDirty = rules !== null && JSON.stringify(rules) !== savedRules;
  const sukiDirty = suki !== null && JSON.stringify(suki) !== savedSuki;
  const anyDirty = storeDirty || rulesDirty || sukiDirty;

  // Undo, and Leave without saving: the form goes back to what is saved.
  function undoStore() {
    if (savedStore) setStore(JSON.parse(savedStore) as StoreForm);
    setStoreErrors({});
    setStoreStatus(NO_STATUS);
  }
  function undoRules() {
    if (savedRules) setRules(JSON.parse(savedRules) as RulesForm);
    setRulesError("");
    setRulesStatus(NO_STATUS);
  }
  function undoSuki() {
    if (savedSuki) setSuki(JSON.parse(savedSuki) as SukiForm);
    setSukiErrors({});
    setSukiStatus(NO_STATUS);
  }

  // What an address shows here: /settings is the list on a phone and Store info on a laptop.
  const shownAt = (pathname: string) => {
    const at = sectionAt(pathname);
    if (at === null) {
      const inSettings = pathname === SETTINGS_PATH || pathname.startsWith(`${SETTINGS_PATH}/`);
      if (!inSettings) return "elsewhere";
    }
    if (at === null || at === "list") return isPhoneLayout() ? "list" : DEFAULT_SECTION;
    return at;
  };
  const guard = useLeaveGuard({
    dirty: anyDirty,
    leaving: (pathname) => shownAt(pathname) !== shownAt(location.pathname),
    discard: () => {
      undoStore();
      undoRules();
      undoSuki();
    },
    inside: root,
  });

  // A new page starts at its top, and focus goes to its title. Back on a phone's list, the list
  // is where it was, with focus on the row that was opened.
  const before = useRef<{ key: string; place: typeof place } | null>(null);
  useLayoutEffect(() => {
    const last = before.current;
    before.current = { key: location.key, place };
    if (!last || last.key === location.key) return;
    if (place === "list" && isPhoneLayout()) {
      scrollPageTo(listScroll);
      if (last.place && last.place !== "list") {
        root.current
          ?.querySelector<HTMLElement>(`[data-section-row="${last.place}"]`)
          ?.focus({ preventScroll: true });
      }
      return;
    }
    scrollPageTo(0);
    // Opened by a search: typing goes on in the search box.
    if ((location.state as { fromSearch?: unknown } | null)?.fromSearch === true) return;
    document.getElementById(`${SECTION[active].panel}Title`)?.focus({ preventScroll: true });
  }, [location.key, location.state, place, active]);

  function openSection(key: SectionKey, event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const to = sectionPath(key);
    if (atList && isPhoneLayout()) {
      listScroll = (document.scrollingElement ?? document.documentElement).scrollTop;
    }
    guard.leave(to, () =>
      navigate(to, { replace: to === location.pathname, state: { fromList: atList } }),
    );
  }

  function backToList() {
    const fromList = (location.state as { fromList?: unknown } | null)?.fromList === true;
    guard.leave(SETTINGS_PATH, () => {
      if (fromList) void navigate(-1);
      else void navigate(SETTINGS_PATH);
    });
  }

  function ask(next: ConfirmQuestion): Promise<boolean> {
    // One question at a time, as the old confirmDialog.
    if (question) return Promise.resolve(false);
    return new Promise((resolve) => {
      setQuestion({
        question: next,
        answer: (confirmed) => {
          setQuestion(null);
          resolve(confirmed);
        },
      });
    });
  }

  // As the old search: a part stays when its name, its line or anything written on its page
  // matches. Every setting's name is written on its page, so a setting's name finds its part.
  // When only one part matches, its page opens beside the list, as the old search opened its tab;
  // typing goes on in the search box. On a phone the list stays, with that one row. A page with
  // changes that aren't saved stays open.
  function search(text: string) {
    setQuery(text);
    const lower = text.trim().toLowerCase();
    if (!lower) {
      setMatches(null);
      return;
    }
    const found = SECTIONS.filter(({ key, title, line, words, panel }) =>
      `${title} ${line} ${words} ${key === "appearance" && canScan ? SCANNER_WORDS : ""} ${document.getElementById(panel)?.textContent ?? ""}`
        .toLowerCase()
        .includes(lower),
    ).map(({ key }) => key);
    setMatches(found);
    const only = found.length === 1 ? found[0] : undefined;
    if (only && only !== active && !isPhoneLayout() && !anyDirty) {
      void navigate(sectionPath(only), {
        replace: true,
        state: { fromList: false, fromSearch: true },
      });
    }
  }

  // A field that changes clears "Saved": the bar is back until it is saved again.
  const clearSaved = (status: SaveStatus) => (status.error ? status : NO_STATUS);

  // STORE INFO ----------------------------------------------------------------------------------
  const setStoreField =
    (field: keyof StoreForm) => (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      setStore((form) => (form ? { ...form, [field]: event.target.value } : form));
      setStoreStatus(clearSaved);
    };

  async function saveStoreInfo(event: FormEvent) {
    event.preventDefault();
    if (!store) return;
    setStoreStatus(NO_STATUS);
    const errors: Record<string, string> = {};
    if (!store.registerName.trim()) errors.registerName = "Register name is required.";
    if (!store.receiptFooter.trim()) errors.receiptFooter = "Receipt footer message is required.";
    if (!store.timezone) errors.timezone = "Choose a timezone.";
    if (!store.dateFormat) errors.dateFormat = "Choose a date format.";
    setStoreErrors(errors);
    if (Object.keys(errors).length) {
      focusFirstError(errors, {
        registerName: "registerName",
        receiptFooter: "receiptFooter",
        timezone: "timezone",
        dateFormat: "dateFormat",
      });
      return;
    }
    const shared = await settings.saveStore({
      address: store.address.trim(),
      contactNumber: store.contactNumber.trim(),
      receiptFooter: store.receiptFooter.trim(),
      timezone: store.timezone,
      dateFormat: store.dateFormat as SettingsData["store"]["dateFormat"],
    });
    if (!shared.ok) {
      setStoreStatus({ text: shared.message, error: true });
      return;
    }
    // The register name is the name of the register this device sells on, once it has one.
    const registerName = store.registerName.trim();
    const registerId = data?.device.registerId ?? "";
    if (registerId && registerName !== data?.device.registerName) {
      const renamed = await settings.renameRegister(registerId, registerName);
      if (!renamed.ok) {
        setStoreStatus({ text: renamed.message, error: true });
        return;
      }
    }
    const here = await settings.saveDevice({ registerName });
    if (!here.ok) {
      setStoreStatus({ text: here.message, error: true });
      return;
    }
    const trimmed: StoreForm = {
      ...store,
      address: store.address.trim(),
      contactNumber: store.contactNumber.trim(),
      registerName: store.registerName.trim(),
      receiptFooter: store.receiptFooter.trim(),
    };
    setStore(trimmed);
    setSavedStore(JSON.stringify(trimmed));
    setStoreStatus({ text: "Saved", error: false });
    void reload();
  }

  /** The Save bar can be far from a field it refused, so the first refused field takes focus. */
  function focusFirstError(errors: Record<string, string>, ids: Record<string, string>) {
    const first = Object.keys(ids).find((field) => errors[field]);
    if (first) document.getElementById(ids[first] ?? "")?.focus();
  }

  // INVENTORY RULES -----------------------------------------------------------------------------
  async function saveRules(event: FormEvent) {
    event.preventDefault();
    if (!rules) return;
    setRulesStatus(NO_STATUS);
    const value = Number(rules.lowStockThreshold);
    const valid = rules.lowStockThreshold.trim() !== "" && Number.isInteger(value) && value >= 0;
    setRulesError(valid ? "" : "Enter a whole number of 0 or more.");
    if (!valid) {
      document.getElementById("lowStockThreshold")?.focus();
      return;
    }
    const result = await settings.saveStore({
      lowStockThreshold: value,
      blockOutOfStockSales: rules.blockOutOfStockSales,
    });
    if (!result.ok) {
      setRulesStatus({ text: result.message, error: true });
      return;
    }
    setSavedRules(JSON.stringify(rules));
    setRulesStatus({ text: "Saved", error: false });
    void reload();
  }

  // SUKI ----------------------------------------------------------------------------------------
  const setSukiField = (field: keyof SukiForm, value: string | boolean) => {
    setSuki((form) => (form ? { ...form, [field]: value } : form));
    setSukiStatus(clearSaved);
  };

  async function saveSuki(event: FormEvent) {
    event.preventDefault();
    if (!suki) return;
    setSukiStatus(NO_STATUS);
    const number = (text: string) => (text.trim() === "" ? Number.NaN : Number(text));
    const whole = (text: string, min: number) =>
      Number.isInteger(number(text)) && number(text) >= min;
    const errors: Record<string, string> = {};
    if (!(number(suki.sukiPesosPerPoint) > 0))
      errors.sukiPesosPerPoint = "Enter an amount greater than 0.";
    if (!(number(suki.sukiPesoValue) > 0)) errors.sukiPesoValue = "Enter an amount greater than 0.";
    if (!whole(suki.sukiMinPointsToRedeem, 0))
      errors.sukiMinPointsToRedeem = "Enter a whole number of 0 or more.";
    if (suki.sukiPointsExpiry === "days" && !whole(suki.sukiPointsExpiryDays, 1))
      errors.sukiPointsExpiryDays = "Enter a whole number greater than 0.";
    setSukiErrors(errors);
    if (Object.keys(errors).length) {
      focusFirstError(errors, {
        sukiPesosPerPoint: "sukiPesosPerPoint",
        sukiPesoValue: "sukiPesoValue",
        sukiMinPointsToRedeem: "sukiMinPointsToRedeem",
        sukiPointsExpiryDays: "sukiPointsExpiryDays",
      });
      return;
    }
    const result = await settings.saveStore({
      sukiEnabled: suki.sukiEnabled,
      sukiPesosPerPoint: Number(suki.sukiPesosPerPoint),
      sukiPesoValue: Number(suki.sukiPesoValue),
      sukiMinPointsToRedeem: Number(suki.sukiMinPointsToRedeem),
      sukiPointsExpiry: suki.sukiPointsExpiry === "days" ? "days" : "none",
      sukiPointsExpiryDays: Number(suki.sukiPointsExpiryDays),
    });
    if (!result.ok) {
      setSukiStatus({ text: result.message, error: true });
      return;
    }
    setSavedSuki(JSON.stringify(suki));
    setSukiStatus({ text: "Saved", error: false });
    void reload();
  }

  // RESET SECTION -------------------------------------------------------------------------------
  async function resetSection(section: "store" | "inventory" | "suki") {
    const confirmed = await ask({
      ...RESET_SECTION[section],
      confirmLabel: "Reset section",
      cancelLabel: "Keep my settings",
      tone: "danger",
    });
    if (!confirmed) return;
    const d = DEFAULT_STORE_SETTINGS;
    const setStatus =
      section === "store"
        ? setStoreStatus
        : section === "inventory"
          ? setRulesStatus
          : setSukiStatus;
    const result =
      section === "store"
        ? await settings.saveStore({
            address: d.address,
            contactNumber: d.contactNumber,
            receiptFooter: d.receiptFooter,
            timezone: d.timezone,
            dateFormat: d.dateFormat,
          })
        : section === "inventory"
          ? await settings.saveStore({
              lowStockThreshold: d.lowStockThreshold,
              blockOutOfStockSales: d.blockOutOfStockSales,
            })
          : await settings.saveStore({
              sukiEnabled: d.sukiEnabled,
              sukiPesosPerPoint: d.sukiPesosPerPoint,
              sukiPesoValue: d.sukiPesoValue,
              sukiMinPointsToRedeem: d.sukiMinPointsToRedeem,
              sukiPointsExpiry: d.sukiPointsExpiry,
              sukiPointsExpiryDays: d.sukiPointsExpiryDays,
            });
    // A register keeps its name: it belongs to the register, not to this section.
    const here =
      result.ok && section === "store" && !data?.device.registerId
        ? await settings.saveDevice({ registerName: DEFAULT_DEVICE_SETTINGS.registerName })
        : result;
    if (!here.ok) {
      setStatus({ text: "Could not reset that section.", error: true });
      return;
    }
    const fresh = apply(await settings.load());
    if (fresh.ok) {
      if (section === "store") {
        fillStore(fresh.value);
        setStoreErrors({});
      }
      if (section === "inventory") {
        fillRules(fresh.value);
        setRulesError("");
      }
      if (section === "suki") {
        fillSuki(fresh.value);
        setSukiErrors({});
      }
    }
    setStatus({ text: "Reset to defaults.", error: false });
  }

  // APPEARANCE ----------------------------------------------------------------------------------
  const dark = data?.device.theme === "dark";
  async function toggleTheme() {
    const result = await settings.saveDevice({ theme: dark ? "light" : "dark" });
    if (result.ok) await reload();
  }
  // The camera scanner's switch (2026-12-25): only where SCAN can show, on phones and tablets.
  const scanning = data?.device.cameraScanner === true;
  async function toggleScanner() {
    const result = await settings.saveDevice({ cameraScanner: !scanning });
    if (result.ok) await reload();
  }

  // Each address has its page; an address Settings doesn't have goes to the list.
  if (place === null) return <Navigate to={SETTINGS_PATH} replace />;

  const categories = data?.categories ?? [];
  const page = (key: SectionKey, children: ReactNode) => (
    <SectionPage
      section={SECTION[key]}
      about={key === "appearance" && canScan ? ABOUT_THIS_DEVICE : undefined}
      shown={active === key}
      onBack={backToList}
    >
      {children}
    </SectionPage>
  );
  const resetButton = (id: string, section: "store" | "inventory" | "suki") => (
    <div className="st-reset">
      <button
        className="settings-button-ghost st-b"
        id={id}
        type="button"
        onClick={() => void resetSection(section)}
      >
        RESET SECTION
      </button>
    </div>
  );

  return (
    <AppShell active="settings">
      <div className="st" ref={root} data-view={atList ? "list" : "page"}>
        <div className="st-list-col">
          <SettingsList
            current={phone && atList ? null : active}
            unsaved={SECTIONS.map(({ key }) => key).filter(
              (key) =>
                (key === "store" && storeDirty) ||
                (key === "inventory" && rulesDirty) ||
                (key === "suki" && sukiDirty),
            )}
            query={query}
            matches={matches}
            onSearch={search}
            onOpen={openSection}
          />
        </div>

        <main className="st-page">
          {message && (
            <p className="settings-status settings-status-error st-load-error" role="alert">
              {message}
            </p>
          )}
          {!data && !message && <p className="settings-help">Loading settings…</p>}

          <div className="st-pages" hidden={!data}>
            {page(
              "store",
              <>
                <form
                  id="storeInfoForm"
                  className="st-stack"
                  noValidate
                  onSubmit={(event) => void saveStoreInfo(event)}
                >
                  <div className="st-card">
                    <h3>Store details</h3>
                    <div className="st-2">
                      <label className="st-f">
                        Address
                        <input
                          id="storeAddress"
                          name="address"
                          type="text"
                          maxLength={120}
                          value={store?.address ?? ""}
                          onChange={setStoreField("address")}
                        />
                        <FieldError id="storeAddressError" text={storeErrors.address} />
                      </label>
                      <label className="st-f">
                        Contact number
                        <input
                          id="contactNumber"
                          name="contactNumber"
                          type="tel"
                          maxLength={30}
                          value={store?.contactNumber ?? ""}
                          onChange={setStoreField("contactNumber")}
                        />
                        <FieldError id="contactNumberError" text={storeErrors.contactNumber} />
                      </label>
                      <label className="st-f">
                        Register name
                        <input
                          id="registerName"
                          name="registerName"
                          type="text"
                          maxLength={40}
                          value={store?.registerName ?? ""}
                          aria-invalid={Boolean(storeErrors.registerName)}
                          onChange={setStoreField("registerName")}
                        />
                        <FieldError id="registerNameError" text={storeErrors.registerName} />
                      </label>
                    </div>
                    <p className="settings-help" id="storeBrandNote">
                      The store name and logo are part of the app ({STORE.name}) and cannot be
                      changed here.
                    </p>
                  </div>

                  <div className="st-card">
                    <h3>Receipt</h3>
                    <label className="st-f">
                      Receipt footer message
                      <input
                        id="receiptFooter"
                        name="receiptFooter"
                        type="text"
                        maxLength={120}
                        required
                        value={store?.receiptFooter ?? ""}
                        aria-invalid={Boolean(storeErrors.receiptFooter)}
                        onChange={setStoreField("receiptFooter")}
                      />
                      <FieldError id="receiptFooterError" text={storeErrors.receiptFooter} />
                    </label>
                    <div className="receipt-preview" aria-label="Receipt preview">
                      <strong>Receipt preview</strong>
                      <div className="receipt-preview-content">
                        <img id="receiptPreviewLogo" alt="" src={STORE.logo} />
                        <div>
                          <b id="receiptPreviewStore">{STORE.name}</b>
                          <small id="receiptPreviewContact">
                            {[store?.address.trim(), store?.contactNumber.trim()]
                              .filter(Boolean)
                              .join(" · ") || "No contact details"}
                          </small>
                        </div>
                      </div>
                      <small id="receiptPreviewFooter">
                        {store?.receiptFooter.trim() || "Receipt footer"}
                      </small>
                    </div>
                  </div>

                  <div className="st-card">
                    <h3>Date and time</h3>
                    <div className="st-2">
                      <label className="st-f">
                        Timezone
                        <SelectWrap>
                          <select
                            id="timezone"
                            name="timezone"
                            value={store?.timezone ?? "Asia/Manila"}
                            onChange={setStoreField("timezone")}
                          >
                            <option value="Asia/Manila">Asia/Manila</option>
                            <option value="Asia/Singapore">Asia/Singapore</option>
                            <option value="UTC">UTC</option>
                          </select>
                        </SelectWrap>
                        <FieldError id="timezoneError" text={storeErrors.timezone} />
                      </label>
                      <label className="st-f">
                        Date format
                        <SelectWrap>
                          <select
                            id="dateFormat"
                            name="dateFormat"
                            value={store?.dateFormat ?? "short"}
                            onChange={setStoreField("dateFormat")}
                          >
                            <option value="short">Short (Tue, Oct 13)</option>
                            <option value="long">Long (Tuesday, October 13)</option>
                            <option value="numeric">Numeric (Tue, 10/13)</option>
                          </select>
                        </SelectWrap>
                        <FieldError id="dateFormatError" text={storeErrors.dateFormat} />
                      </label>
                    </div>
                    <p className="settings-help" id="datePreview">
                      {`Date preview: ${formatStoreDate(new Date(), store?.timezone, store?.dateFormat)}`}
                    </p>
                  </div>
                </form>
                <StoreCodePanel />
                {resetButton("resetStoreInfo", "store")}
                <SaveBar
                  form="storeInfoForm"
                  dirty={storeDirty}
                  status={storeStatus}
                  statusId="settingsStatus"
                  onUndo={undoStore}
                />
              </>,
            )}

            {page(
              "inventory",
              <>
                <form
                  id="inventoryRulesForm"
                  className="st-stack"
                  noValidate
                  onSubmit={(event) => void saveRules(event)}
                >
                  <div className="st-card">
                    <h3>Low stock</h3>
                    <label className="st-f st-narrow">
                      Low-stock threshold
                      <input
                        id="lowStockThreshold"
                        name="lowStockThreshold"
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        required
                        value={rules?.lowStockThreshold ?? ""}
                        aria-invalid={Boolean(rulesError)}
                        onChange={(event) => {
                          const value = event.target.value;
                          setRules((form) => (form ? { ...form, lowStockThreshold: value } : form));
                          setRulesStatus(clearSaved);
                        }}
                      />
                      <FieldError id="lowStockThresholdError" text={rulesError} />
                    </label>
                  </div>
                  <div className="st-card">
                    <h3>Out of stock</h3>
                    <label className="settings-checkbox st-check">
                      <input
                        id="blockOutOfStockSales"
                        name="blockOutOfStockSales"
                        type="checkbox"
                        checked={rules?.blockOutOfStockSales ?? true}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setRules((form) =>
                            form ? { ...form, blockOutOfStockSales: checked } : form,
                          );
                          setRulesStatus(clearSaved);
                        }}
                      />
                      <span>Block selling when stock is zero</span>
                    </label>
                    <p className="settings-help">
                      When enabled, checkout also prevents quantities above available stock.
                    </p>
                  </div>
                </form>
                {resetButton("resetInventoryRules", "inventory")}
                <SaveBar
                  form="inventoryRulesForm"
                  dirty={rulesDirty}
                  status={rulesStatus}
                  statusId="inventoryRulesStatus"
                  onUndo={undoRules}
                />
              </>,
            )}

            {page(
              "categories",
              <div className="st-card category-summary">
                <div className="st-card-head">
                  <div>
                    <h3>Your categories</h3>
                    <small id="categoryManagementSummary">{categoryCount(categories.length)}</small>
                  </div>
                  <button
                    ref={manageButton}
                    id="openCategoryManagement"
                    className="st-b category-manage-button"
                    type="button"
                    aria-label="Manage categories"
                    onClick={() => setManaging(true)}
                  >
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M4 7h16M4 12h16M4 17h16" />
                      <circle cx="9" cy="7" r="2" />
                      <circle cx="15" cy="12" r="2" />
                      <circle cx="11" cy="17" r="2" />
                    </svg>
                    MANAGE
                  </button>
                </div>
                <ul id="categorySummaryChips" className="st-lines">
                  {categories.map((category) => (
                    <li key={category.id} className="st-line category-summary-chip">
                      <img src={iconUrl(category.iconId)} alt="" />
                      <span>
                        <b>{category.name}</b>
                        <small>{plural(category.products, "product", "products")}</small>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="settings-help">
                  Category order is used in Checkout, Inventory, and Reports. Renaming keeps
                  products and historical report categories aligned; deleting a category first moves
                  its products.
                </p>
              </div>,
            )}

            {page(
              "suki",
              <>
                <form
                  id="sukiSettingsForm"
                  className="st-stack"
                  noValidate
                  onSubmit={(event) => void saveSuki(event)}
                >
                  <div className="st-card">
                    <h3>Active checkout rules</h3>
                    <p>
                      Configure how purchases earn points, how much each point is worth, redemption
                      minimums, and expiry.
                    </p>
                    <div className="settings-checkbox suki-enabled-row st-check">
                      <input
                        id="sukiEnabled"
                        name="sukiEnabled"
                        type="checkbox"
                        checked={suki?.sukiEnabled ?? true}
                        onChange={(event) => setSukiField("sukiEnabled", event.target.checked)}
                      />
                      <label htmlFor="sukiEnabled">Enable Suki Rewards</label>
                    </div>
                  </div>
                  <div className="st-card">
                    <h3>Earning points</h3>
                    <label className="st-f st-narrow">
                      Pesos spent per 1 point
                      <input
                        id="sukiPesosPerPoint"
                        name="sukiPesosPerPoint"
                        type="number"
                        min="0.01"
                        step="0.01"
                        required
                        value={suki?.sukiPesosPerPoint ?? ""}
                        aria-invalid={Boolean(sukiErrors.sukiPesosPerPoint)}
                        onChange={(event) => setSukiField("sukiPesosPerPoint", event.target.value)}
                      />
                      <FieldError id="sukiPesosPerPointError" text={sukiErrors.sukiPesosPerPoint} />
                    </label>
                  </div>
                  <div className="st-card">
                    <h3>Using points</h3>
                    <div className="st-2">
                      <label className="st-f">
                        Peso value of 1 point
                        <input
                          id="sukiPesoValue"
                          name="sukiPesoValue"
                          type="number"
                          min="0.01"
                          step="0.01"
                          required
                          value={suki?.sukiPesoValue ?? ""}
                          aria-invalid={Boolean(sukiErrors.sukiPesoValue)}
                          onChange={(event) => setSukiField("sukiPesoValue", event.target.value)}
                        />
                        <FieldError id="sukiPesoValueError" text={sukiErrors.sukiPesoValue} />
                      </label>
                      <label className="st-f">
                        Minimum points to redeem
                        <input
                          id="sukiMinPointsToRedeem"
                          name="sukiMinPointsToRedeem"
                          type="number"
                          min="0"
                          step="1"
                          required
                          value={suki?.sukiMinPointsToRedeem ?? ""}
                          aria-invalid={Boolean(sukiErrors.sukiMinPointsToRedeem)}
                          onChange={(event) =>
                            setSukiField("sukiMinPointsToRedeem", event.target.value)
                          }
                        />
                        <FieldError
                          id="sukiMinPointsToRedeemError"
                          text={sukiErrors.sukiMinPointsToRedeem}
                        />
                      </label>
                    </div>
                  </div>
                  <div className="st-card">
                    <h3>Expiry</h3>
                    <div className="st-2">
                      <label className="st-f">
                        Points expiry
                        <SelectWrap>
                          <select
                            id="sukiPointsExpiry"
                            name="sukiPointsExpiry"
                            value={suki?.sukiPointsExpiry ?? "none"}
                            onChange={(event) =>
                              setSukiField("sukiPointsExpiry", event.target.value)
                            }
                          >
                            <option value="none">No expiry</option>
                            <option value="days">Expire after a number of days</option>
                          </select>
                        </SelectWrap>
                        <FieldError id="sukiPointsExpiryError" text={sukiErrors.sukiPointsExpiry} />
                      </label>
                      <label
                        className="st-f"
                        id="sukiPointsExpiryDaysField"
                        hidden={suki?.sukiPointsExpiry !== "days"}
                      >
                        Expiry days
                        <input
                          id="sukiPointsExpiryDays"
                          name="sukiPointsExpiryDays"
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={suki?.sukiPointsExpiryDays ?? ""}
                          aria-invalid={Boolean(sukiErrors.sukiPointsExpiryDays)}
                          onChange={(event) =>
                            setSukiField("sukiPointsExpiryDays", event.target.value)
                          }
                        />
                        <FieldError
                          id="sukiPointsExpiryDaysError"
                          text={sukiErrors.sukiPointsExpiryDays}
                        />
                      </label>
                    </div>
                  </div>
                  <p className="settings-help st-note">
                    Checkout uses these rules immediately after saving. Existing customer data is
                    preserved.
                  </p>
                </form>
                <DeviceStatus active={active === "suki"} />
                {resetButton("resetSukiSettings", "suki")}
                <SaveBar
                  form="sukiSettingsForm"
                  dirty={sukiDirty}
                  status={sukiStatus}
                  statusId="sukiSettingsStatus"
                  onUndo={undoSuki}
                />
              </>,
            )}

            {page(
              "data",
              <>
                {data && <ExportPanel settingsData={data} />}
                <ImportPanel />
                <p className="settings-help st-note">
                  This is a demo: sample data only, kept in this browser. To bring the first sample
                  data back, open Account in the menu and choose Reset demo.
                </p>
              </>,
            )}

            {page("archive", <ArchivePanel />)}

            {page(
              "appearance",
              <>
                <div className="st-card" id="appearanceForm">
                  <h3>Theme</h3>
                  <div className="theme-toggle-row">
                    <span id="themeToggleLabel">Dark mode</span>
                    <button
                      id="themeToggle"
                      className={`theme-toggle settings-button-ghost${dark ? " is-on" : ""}`}
                      type="button"
                      role="switch"
                      aria-checked={dark}
                      aria-labelledby="themeToggleLabel"
                      onClick={() => void toggleTheme()}
                    >
                      <span className="theme-toggle-icon" aria-hidden="true">
                        {dark ? "☾" : "☀"}
                      </span>
                      <span className="theme-toggle-track">
                        <span></span>
                      </span>
                    </button>
                  </div>
                </div>
                {canScan && (
                  <div className="st-card" id="cameraScannerForm">
                    <h3>Camera scanner</h3>
                    <div className="theme-toggle-row">
                      <span id="cameraScannerLabel">Scan with the camera</span>
                      <button
                        id="cameraScannerToggle"
                        className={`theme-toggle settings-button-ghost${scanning ? " is-on" : ""}`}
                        type="button"
                        role="switch"
                        aria-checked={scanning}
                        aria-labelledby="cameraScannerLabel"
                        aria-describedby="cameraScannerHelp"
                        onClick={() => void toggleScanner()}
                      >
                        <span className="theme-toggle-track">
                          <span></span>
                        </span>
                      </button>
                    </div>
                    <p id="cameraScannerHelp">
                      Shows a SCAN button in Checkout and in the product form, on this device only.
                    </p>
                    <p className="st-card-foot">Merx never saves or sends what the camera sees.</p>
                  </div>
                )}
              </>,
            )}
          </div>
        </main>

        {managing && data && (
          <CategoryManager
            categories={categories}
            settings={settings}
            ask={ask}
            onChanged={reload}
            onClose={() => {
              setManaging(false);
              manageButton.current?.focus();
            }}
          />
        )}
        {question && <ConfirmDialog question={question.question} onAnswer={question.answer} />}
        {guard.dialog}
      </div>
    </AppShell>
  );
}
