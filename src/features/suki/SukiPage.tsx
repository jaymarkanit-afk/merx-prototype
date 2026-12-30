import sukiCss from "../../../css/suki-reward.css?inline";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { AppShell } from "../../app/AppShell";
import { cardOwners, useCardReader } from "../../app/cards/useCardReader";
import { useAuth } from "../../app/auth";
import { deleteOutcomeText } from "../../app/archiveText";
import { DeletePermanentlyDialog } from "../../app/DeletePermanentlyDialog";
import { ArchivedPrompt } from "../../app/ArchivedPrompt";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import { storeDateString } from "../../domain/dates";
import { formatPeso } from "../../domain/money";
import {
  balance,
  cardEnding,
  cardLabels,
  cardSerials,
  checkSukiFields,
  displayPoints,
  formatSukiDate,
  hasCard,
  isReadyToRedeem,
  type SukiCustomer,
} from "../../domain/suki";
import type { ArchivedItem, ReadResult, SukiData, WriteResult } from "../../repositories";
import type { CardKind, NewSuki } from "../../repositories/suki";

type Filter = "all" | "linked" | "unlinked" | "ready" | "inactive";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["linked", "Has a card"],
  ["unlinked", "No card"],
  ["ready", "Ready to redeem"],
  ["inactive", "Inactive"],
];
type Confirm = { kind: "delete" | "unlink-nfc" | "unlink-usb"; customer: SukiCustomer };

const NfcLogo = ({ className }: { className: string }) => (
  <svg
    className={className}
    viewBox="0 0 100 100"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <rect
      x="18"
      y="22"
      width="38"
      height="56"
      rx="7"
      fill="none"
      stroke="currentColor"
      strokeWidth="7"
    />
    <path
      d="M46 39 C55 44 55 56 46 61"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <path
      d="M59 30 C75 41 75 59 59 70"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
    />
    <path
      d="M72 21 C94 37 94 63 72 79"
      fill="none"
      stroke="currentColor"
      strokeWidth="6"
      strokeLinecap="round"
    />
  </svg>
);

export function SukiPage() {
  usePageStyle("suki-page", sukiCss);
  const { suki, archive } = useRepositories();
  const { state } = useAuth();
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  const [data, setData] = useState<SukiData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tab, setTab] = useState<"scan" | "all">("scan");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<SukiCustomer | null>(null);
  const [archivedPrompt, setArchivedPrompt] = useState<{
    item: ArchivedItem;
    create: () => Promise<void>;
  } | null>(null);
  const [adding, setAdding] = useState(false);
  // A new number each time the form opens, so it starts empty.
  const [addCount, setAddCount] = useState(0);
  const [now, setNow] = useState(() => new Date());
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [scan, setScan] = useState({
    title: "",
    status: "",
    cardRead: "",
    unknown: "",
    waiting: false,
  });
  const [readerState, setReaderState] = useState<{
    working: boolean;
    title: string;
    help: string;
  } | null>(null);
  const [attachTo, setAttachTo] = useState("");
  const cancelScan = useRef<() => void>(() => undefined);
  const [busy, setBusy] = useState(false);

  const apply = useCallback((result: ReadResult<SukiData>) => {
    if (result.ok) {
      setData(result.value);
      setNow(new Date());
    } else setMessage(result.message);
  }, []);
  const reload = useCallback(async () => apply(await suki.load()), [suki, apply]);
  useEffect(() => {
    let live = true;
    const load = () => {
      void suki.load().then((result) => {
        if (live) apply(result);
      });
    };
    load();
    const unsubscribe = suki.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [suki, apply]);

  // Escape closes only the box on top: a confirmation over the details, then the details.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (confirm) setConfirm(null);
      else if (detailId) setDetailId(null);
      else if (adding) setAdding(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirm, detailId, adding]);

  const rules = data?.settings;
  const customers = useMemo(() => data?.customers ?? [], [data]);
  const withoutCard = customers
    .filter((customer) => !customer.cardCode)
    .sort((a, b) => a.name.localeCompare(b.name));
  const ready = useCallback(
    (customer: SukiCustomer) => (rules ? isReadyToRedeem(customer, rules, now) : false),
    [rules, now],
  );

  const list = useMemo(() => {
    const text = query.toLowerCase().trim();
    const fields = (customer: SukiCustomer) => ({
      name: String(customer.name || "").toLowerCase(),
      phone: String(customer.phone || "").toLowerCase(),
      card: `${customer.nfcId || ""} ${customer.cardCode || ""}`.toLowerCase(),
    });
    const matches = (customer: SukiCustomer) => {
      if (filter === "linked") return Boolean(customer.active && hasCard(customer));
      if (filter === "unlinked") return !hasCard(customer);
      if (filter === "ready") return ready(customer);
      if (filter === "inactive") return !customer.active;
      return true;
    };
    const rank = (customer: SukiCustomer) => {
      if (!text) return 0;
      const { name, phone, card } = fields(customer);
      if (name.startsWith(text)) return 0;
      if (phone.startsWith(text) || card.startsWith(text)) return 1;
      return 2;
    };
    return customers
      .filter(matches)
      .filter((customer) => {
        const { name, phone, card } = fields(customer);
        return !text || name.includes(text) || phone.includes(text) || card.includes(text);
      })
      .sort(
        (a, b) => rank(a) - rank(b) || String(a.name || "").localeCompare(String(b.name || "")),
      );
  }, [customers, query, filter, ready]);

  async function run(work: Promise<{ ok: boolean; message?: string }>, after: () => void) {
    setBusy(true);
    setMessage(null);
    const result = await work;
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message ?? "That did not work.");
      return;
    }
    after();
    await reload();
  }

  // THE SCAN TAB AND CARDS --------------------------------------------------------------------
  function showScanned(customer: SukiCustomer, code = "") {
    setScan((current) => ({
      ...current,
      cardRead: code ? `Card ····${cardEnding(code)}` : "",
      title: customer.name,
      status: rules
        ? `${displayPoints(customer, rules, now)}/${rules.maxPoints} points • ${formatPeso(
            balance(customer, rules, now),
          )} reward`
        : "",
      unknown: "",
    }));
    setDetailId(customer.id);
  }
  function showUnknown(code: string) {
    setAttachTo(withoutCard[0]?.id ?? "");
    setScan((current) => ({ ...current, unknown: code, title: "Card not registered" }));
  }
  function handleCardTap(code: string, customer: SukiCustomer | null) {
    if (!customer) showUnknown(code);
    else showScanned(customer, code);
  }
  // Only the Scan tab with nothing open over it is waiting for a card.
  const cards = useCardReader(
    customers,
    (code, customer) => {
      if (adding) return;
      handleCardTap(code, customer);
    },
    () => tab === "scan" && !adding && !detailId && !confirm,
  );
  useEffect(() => {
    if (cards.nfc) return;
    cards.reader.onStatus((status) => setReaderState(status));
  }, [cards.nfc, cards.reader]);

  async function scanButtonPressed() {
    if (!cards.nfc) {
      // On a browser without Web NFC the icon asks for a tap on the USB reader.
      setScan((current) => ({
        ...current,
        waiting: true,
        unknown: "",
        title: "Waiting for a card. Tap it on the reader now.",
      }));
      const cancelled = { value: false };
      cancelScan.current = () => {
        cancelled.value = true;
        cards.reader.cancelCapture();
      };
      const code = await cards.reader.arm();
      setScan((current) => ({ ...current, waiting: false }));
      if (code) {
        const owners = cardOwners(customers, code);
        handleCardTap(code, owners.length === 1 ? (owners[0] ?? null) : null);
        return;
      }
      setScan((current) => ({
        ...current,
        title: "Waiting for a card",
        status: cancelled.value ? "Cancelled." : "No card was read. Press the icon to try again.",
      }));
      return;
    }
    setScan((current) => ({
      ...current,
      waiting: true,
      title: "Waiting for Card...",
      status: "Hold the Suki card near the back of your phone.",
    }));
    await cards.scanNfc(
      (nfcId) => {
        const found = customers.find((customer) => customer.nfcId === nfcId);
        if (!found) {
          setScan((current) => ({
            ...current,
            waiting: false,
            title: "Unknown Card",
            status: `NFC ID ${nfcId} is not linked to a Suki customer.`,
          }));
          return;
        }
        setScan((current) => ({ ...current, waiting: false }));
        showScanned(found);
      },
      (error) => setScan((current) => ({ ...current, waiting: false, status: error })),
    );
  }

  async function attachUnknown() {
    const code = scan.unknown;
    const result = await suki.addCard(attachTo, code, "usb");
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    const fresh = await suki.load();
    apply(fresh);
    const attached = fresh.ok ? fresh.value.customers.find((entry) => entry.id === attachTo) : null;
    if (!attached) return;
    setMessage(`Card attached to ${attached.name}.`);
    showScanned(attached, code);
  }

  // A card read in the details: a new card for a customer, or the owner replacing one.
  async function linkCard(customer: SukiCustomer, kind: CardKind, code: string) {
    const replacing = kind === "usb" ? Boolean(customer.cardCode) : Boolean(customer.nfcId);
    if (replacing) {
      const removed = await suki.removeCard(customer.id, kind);
      if (!removed.ok) return removed;
    }
    const result = await suki.addCard(customer.id, code, kind);
    await reload();
    return result;
  }

  if (!data || !rules) {
    return (
      <AppShell active="suki">
        <main className="phone" aria-label="Suki merchant rewards">
          {message ? (
            <p role="alert">{message}</p>
          ) : (
            <p className="suki-loading">Loading Suki Rewards…</p>
          )}
        </main>
      </AppShell>
    );
  }

  const detail = customers.find((customer) => customer.id === detailId) ?? null;
  const maxPoints = rules.maxPoints;

  return (
    <AppShell active="suki">
      <main className="phone" aria-label="Suki merchant rewards">
        <section className="suki-disabled-notice" id="sukiDisabledNotice" hidden={rules.enabled}>
          <div className="eyebrow">SUKI REWARDS</div>
          <h2>Suki Rewards is turned off</h2>
          <p>Enable Suki Rewards in Settings to manage customer cards and rewards.</p>
          {owner && <Link to="/settings/suki">OPEN SETTINGS</Link>}
        </section>
        <section className="suki-content" hidden={!rules.enabled}>
          <div className="suki-toolbar">
            <div>
              <div className="eyebrow">CUSTOMER LOYALTY</div>
              <h2 className="suki-heading">Suki Rewards</h2>
            </div>
            <button
              className="add-suki-button"
              id="openAddSuki"
              type="button"
              onClick={() => {
                setAddCount((count) => count + 1);
                setAdding(true);
              }}
            >
              + Add Suki
            </button>
          </div>
          {message && (
            <p className="suki-toast" role="alert">
              {message}
            </p>
          )}
          <div className="suki-tabs" role="tablist" aria-label="Suki views">
            {(
              [
                ["scan", "scanTab", "scanView", "Scan"],
                ["all", "allSukisTab", "allSukisView", "All Sukis"],
              ] as const
            ).map(([name, id, panel, label]) => (
              <button
                key={name}
                className={`suki-tab${tab === name ? " is-active" : ""}`}
                id={id}
                type="button"
                role="tab"
                aria-selected={tab === name}
                aria-controls={panel}
                onClick={() => setTab(name)}
              >
                {label}
              </button>
            ))}
          </div>

          <section
            className="suki-view scan-view"
            id="scanView"
            role="tabpanel"
            aria-labelledby="scanTab"
            hidden={tab !== "scan"}
          >
            <div className="nfc-reader-card">
              <button
                className="nfc-button"
                id="scanButton"
                type="button"
                aria-label="Scan NFC card"
                title="Scan NFC card"
                disabled={scan.waiting}
                onClick={() => void scanButtonPressed()}
              >
                <NfcLogo className="nfc-logo" />
              </button>
              <h1 id="scanTitle">
                {scan.title || (cards.nfc ? "Ready for NFC card" : "Waiting for a card")}
              </h1>
              <p className="scan-copy">
                {cards.nfc
                  ? "Hold an NFC card near the back of the Android phone."
                  : "A USB reader types the card number for you."}
              </p>
              <p className="scan-hint" id="scanStatus" aria-live="polite">
                {scan.status ||
                  (cards.nfc && !scan.title ? "Press the NFC icon to start the reader." : "")}
              </p>
              <p className="scan-hint" id="scanCardRead" aria-live="polite">
                {scan.cardRead}
              </p>
              <div
                className={`usb-reader-state${readerState?.working ? " is-working" : ""}`}
                id="usbReaderState"
                hidden={cards.nfc}
              >
                <strong id="usbReaderStateTitle">{readerState?.title}</strong>
                <p id="usbReaderStateHelp">{readerState?.help}</p>
                <button
                  className="secondary-button"
                  id="usbScanCancel"
                  type="button"
                  hidden={!scan.waiting || cards.nfc}
                  onClick={() => cancelScan.current()}
                >
                  Cancel
                </button>
              </div>
              <div className="usb-card-unknown" id="usbCardUnknown" hidden={!scan.unknown}>
                <strong>Card not registered</strong>
                <p id="usbUnknownCode">{`Card ${scan.unknown}`}</p>
                <label htmlFor="usbAttachCustomer">Attach it to</label>
                <select
                  id="usbAttachCustomer"
                  value={attachTo}
                  onChange={(event) => setAttachTo(event.target.value)}
                >
                  {withoutCard.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </select>
                <button
                  className="secondary-button"
                  id="usbAttachCard"
                  type="button"
                  disabled={withoutCard.length === 0}
                  onClick={() => void attachUnknown()}
                >
                  Attach card to customer
                </button>
              </div>
            </div>
          </section>

          <section
            className="suki-view all-sukis-view"
            id="allSukisView"
            role="tabpanel"
            aria-labelledby="allSukisTab"
            hidden={tab !== "all"}
          >
            <section className="suki-overview" aria-label="Suki rewards summary">
              <article className="suki-overview-card">
                <span>Total Customers</span>
                <strong id="sukiTotalCustomers">{customers.length}</strong>
              </article>
              <article className="suki-overview-card">
                <span>Active Cards</span>
                <strong id="sukiActiveCards">
                  {customers.filter((customer) => customer.active && hasCard(customer)).length}
                </strong>
              </article>
              <article className="suki-overview-card">
                <span>Ready to Redeem</span>
                <strong id="sukiReadyRewards">{customers.filter(ready).length}</strong>
              </article>
              <article className="suki-overview-card">
                <span>Total Rewards</span>
                <strong id="sukiTotalRewards">
                  {formatPeso(
                    customers.reduce((sum, customer) => sum + balance(customer, rules, now), 0),
                  )}
                </strong>
              </article>
            </section>
            <label className="suki-search" htmlFor="sukiSearch">
              <span aria-hidden="true"> ⌕ </span>
              <input
                id="sukiSearch"
                type="search"
                placeholder="Search by name, phone, or card"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div
              className="suki-filters"
              id="sukiFilters"
              role="group"
              aria-label="Filter Suki customers"
            >
              {FILTERS.map(([name, label]) => (
                <button
                  key={name}
                  className={`suki-filter${filter === name ? " is-active" : ""}`}
                  type="button"
                  data-suki-filter={name}
                  aria-pressed={filter === name}
                  onClick={() => setFilter(name)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="suki-list" id="sukiList" aria-live="polite">
              {list.length ? (
                list.map((customer) => {
                  const points = displayPoints(customer, rules, now);
                  const isReady = ready(customer);
                  const status = !customer.active ? "Inactive" : isReady ? "Ready to redeem" : "";
                  return (
                    <div className="suki-card-wrap" key={customer.id}>
                      <button
                        className={`suki-card ${isReady ? "is-ready" : ""} ${customer.active ? "" : "is-inactive"}`}
                        type="button"
                        data-suki-id={customer.id}
                        onClick={() => setDetailId(customer.id)}
                      >
                        <div className="suki-card-main">
                          <strong className="suki-card-name">{customer.name}</strong>
                          <small className="suki-card-phone">
                            {customer.phone ? customer.phone : "No phone number"}
                          </small>
                          {status && (
                            <span
                              className={`suki-card-status ${isReady ? "is-ready" : ""} ${customer.active ? "" : "is-inactive"}`}
                            >
                              {status}
                            </span>
                          )}
                          <span className="suki-card-badges">
                            {cardLabels(customer).map((label) => (
                              <span key={label}>{label}</span>
                            ))}
                          </span>
                          <div
                            className="suki-card-progress"
                            aria-label={`${points} of ${maxPoints} points`}
                          >
                            <span
                              style={{
                                width: `${Math.min(100, Math.round((points / maxPoints) * 100))}%`,
                              }}
                            ></span>
                          </div>
                        </div>
                        <div className="suki-card-stats">
                          <div>
                            <strong>{`${points}/${maxPoints} points`}</strong>
                            <small>Stamps</small>
                          </div>
                          <div>
                            <strong>{formatPeso(balance(customer, rules, now))}</strong>
                            <small>Reward</small>
                          </div>
                        </div>
                      </button>
                      {owner && (
                        <SukiCardMenu
                          name={customer.name}
                          busy={busy}
                          onArchive={() =>
                            void run(suki.archive(customer.id), () =>
                              setMessage(
                                `${customer.name} is archived. Restore them in Settings, Archive.`,
                              ),
                            )
                          }
                          onDelete={() => setDeletingCustomer(customer)}
                        />
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="empty-results">No Suki customers found.</div>
              )}
            </div>
          </section>
        </section>
      </main>

      {deletingCustomer && (
        <DeletePermanentlyDialog
          kind="customer"
          name={deletingCustomer.name}
          onClose={() => setDeletingCustomer(null)}
          onDelete={async (typed) => {
            const result = await archive.deleteForever("customer", deletingCustomer.id, typed);
            if (!result.ok) return result.message;
            setMessage(deleteOutcomeText(deletingCustomer.name, result.value));
            setDeletingCustomer(null);
            await reload();
            return null;
          }}
        />
      )}

      <AddSuki
        key={addCount}
        open={adding}
        busy={busy}
        onClose={() => setAdding(false)}
        cards={cards}
        customers={customers}
        onSave={(customer) => {
          const create = () =>
            run(suki.add(customer), () => {
              setAdding(false);
              setMessage(`${customer.name} has been added successfully.`);
            });
          // Only an owner can restore, so only an owner is offered the archived one.
          if (!owner) return void create();
          void archive.findArchived("customer", customer.name).then((found) => {
            if (found.ok && found.value) setArchivedPrompt({ item: found.value, create });
            else void create();
          });
        }}
      />
      {archivedPrompt && (
        <ArchivedPrompt
          item={archivedPrompt.item}
          onClose={() => setArchivedPrompt(null)}
          onCreateNew={() => {
            const { create } = archivedPrompt;
            setArchivedPrompt(null);
            void create();
          }}
          onRestore={async () => {
            const { item } = archivedPrompt;
            const result = await archive.restore("customer", item.id);
            if (!result.ok) return result.message;
            setArchivedPrompt(null);
            setAdding(false);
            setMessage(`${item.name} is back. Their points start again at 0.`);
            await reload();
            return null;
          }}
        />
      )}

      <div className="suki-modal" id="detailModal" hidden={!detail}>
        <section
          className="suki-dialog detail-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detailTitle"
        >
          <div className="dialog-heading">
            <div>
              <div className="eyebrow">SUKI DETAILS</div>
              <h2 id="detailTitle">{detail?.name ?? "Customer"}</h2>
            </div>
            <button
              className="dialog-close"
              id="closeDetail"
              type="button"
              aria-label="Close customer details"
              onClick={() => setDetailId(null)}
            >
              ×
            </button>
          </div>
          <div id="detailContent" className="detail-content">
            {detail && (
              <SukiDetails
                customer={detail}
                points={displayPoints(detail, rules, now)}
                maxPoints={maxPoints}
                reward={balance(detail, rules, now)}
                owner={owner}
                onConfirm={(kind) => setConfirm({ kind, customer: detail })}
                onClose={() => setDetailId(null)}
                cards={cards}
                customers={customers}
                onLink={(kind, code) => linkCard(detail, kind, code)}
              />
            )}
          </div>
        </section>
      </div>

      <div
        className="suki-modal"
        id={confirm?.kind === "delete" ? "deleteSukiModal" : "unlinkNfcModal"}
        hidden={!confirm}
      >
        <section
          className={`suki-dialog${confirm?.kind === "delete" ? " delete-suki-dialog" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirmSukiTitle"
        >
          <div className="dialog-heading">
            <div>
              <div className="eyebrow">
                {confirm?.kind === "delete" ? "CUSTOMER MANAGEMENT" : "CARD MANAGEMENT"}
              </div>
              <h2 id="confirmSukiTitle">
                {confirm?.kind === "delete"
                  ? "Archive Suki?"
                  : confirm?.kind === "unlink-usb"
                    ? "Remove USB Card?"
                    : "Unlink NFC Card?"}
              </h2>
            </div>
            <button
              className="dialog-close"
              type="button"
              aria-label="Close confirmation"
              onClick={() => setConfirm(null)}
            >
              ×
            </button>
          </div>
          <p className="delete-suki-copy">
            {confirm?.kind === "delete"
              ? `${confirm.customer.name} moves to Settings, Archive, with their card. You can restore them there.`
              : `Unlink the ${confirm?.kind === "unlink-usb" ? "USB" : "NFC"} card from ${confirm?.customer.name ?? ""}?`}
          </p>
          <div className="dialog-actions">
            <button className="cancel-button" type="button" onClick={() => setConfirm(null)}>
              {confirm?.kind === "delete" ? "Keep Suki" : "Keep Card"}
            </button>
            <button
              className="secondary-button delete-button"
              type="button"
              disabled={busy}
              onClick={() => {
                if (!confirm) return;
                const { kind, customer } = confirm;
                void run(
                  kind === "delete"
                    ? suki.archive(customer.id)
                    : suki.removeCard(customer.id, kind === "unlink-usb" ? "usb" : "nfc"),
                  () => {
                    setConfirm(null);
                    if (kind === "delete") setDetailId(null);
                  },
                );
              }}
            >
              {confirm?.kind === "delete" ? "Archive Suki" : "Unlink Card"}
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function SukiDetails({
  customer,
  points,
  maxPoints,
  reward,
  owner,
  onConfirm,
  onClose,
  cards,
  customers,
  onLink,
}: {
  customer: SukiCustomer;
  points: number;
  maxPoints: number;
  reward: number;
  owner: boolean;
  cards: ReturnType<typeof useCardReader>;
  customers: SukiCustomer[];
  onLink: (kind: CardKind, code: string) => Promise<WriteResult>;
  onConfirm: (kind: Confirm["kind"]) => void;
  onClose: () => void;
}) {
  const progress = Math.min(100, (points / maxPoints) * 100);
  const remaining = Math.max(0, maxPoints - points);
  const history = customer.history;
  const [linkText, setLinkText] = useState("Ready to link a card.");
  const [linking, setLinking] = useState(false);
  const [usbText, setUsbText] = useState("");
  const [usbWaiting, setUsbWaiting] = useState(false);
  const usbCancel = useRef<() => void>(() => undefined);

  async function linkNfc() {
    setLinking(true);
    setLinkText("Hold the NFC card near the back of your phone.");
    await cards.scanNfc(
      (nfcId) => {
        if (customers.some((entry) => entry.nfcId === nfcId)) {
          setLinking(false);
          setLinkText("This card is already linked to an existing account.");
          return;
        }
        void onLink("nfc", nfcId).then((result) => {
          setLinking(false);
          if (!result.ok) setLinkText(result.message);
        });
      },
      (error) => {
        setLinking(false);
        setLinkText(error);
      },
    );
  }

  async function scanUsb() {
    setUsbWaiting(true);
    setUsbText("Tap the card on the reader now.");
    const cancelled = { value: false };
    usbCancel.current = () => {
      cancelled.value = true;
      cards.reader.cancelCapture();
    };
    const code = await cards.reader.capture();
    setUsbWaiting(false);
    if (!code) {
      setUsbText(cancelled.value ? "Cancelled." : "No card was read. Try again.");
      return;
    }
    const taken = cardOwners(customers, code).find((entry) => entry.id !== customer.id);
    if (taken) {
      setUsbText(`This card is already registered to ${taken.name}.`);
      return;
    }
    const result = await onLink("usb", code);
    setUsbText(result.ok ? "" : result.message);
  }

  return (
    <div className="suki-detail-layout">
      <div className="suki-profile-card">
        <div className="suki-profile-avatar">{customer.name.charAt(0).toUpperCase()}</div>
        <div className="suki-profile-info">
          <h3>{customer.name}</h3>
          <p>Suki Customer</p>
        </div>
      </div>
      <section className="suki-info-section">
        <div className="suki-section-heading">
          <div>
            <span className="suki-section-label">CUSTOMER INFORMATION</span>
            <h4>Personal Details</h4>
          </div>
        </div>
        <div className="suki-info-grid">
          <div className="suki-info-item">
            <span>Full Name</span>
            <strong>{customer.name}</strong>
          </div>
          <div className="suki-info-item">
            <span>Phone Number</span>
            <strong>{customer.phone ? customer.phone : "Not provided"}</strong>
          </div>
          <div className="suki-info-item">
            <span>Date Joined</span>
            <strong>{formatSukiDate(customer.joined)}</strong>
          </div>
          <div className="suki-info-item">
            <span>Account Status</span>
            <strong className="suki-status-active">
              {customer.active ? "Active" : "Inactive"}
            </strong>
          </div>
        </div>
      </section>
      <section className="suki-info-section">
        <div className="suki-section-heading">
          <div>
            <span className="suki-section-label">REWARDS</span>
            <h4>Loyalty Progress</h4>
          </div>
        </div>
        <div className="suki-reward-grid">
          <div className="suki-reward-stat">
            <span>Stamps</span>
            <strong>
              {points}
              <small>{` / ${maxPoints}`}</small>
            </strong>
          </div>
          <div className="suki-reward-stat">
            <span>Reward Balance</span>
            <strong>{formatPeso(reward)}</strong>
          </div>
        </div>
        <div className="suki-progress-box">
          <div className="suki-progress-header">
            <span>Stamp Progress</span>
            <strong>{`${Math.round(progress)}%`}</strong>
          </div>
          <div className="suki-progress-track" aria-label="Stamp progress">
            <div className="suki-progress-fill" style={{ width: `${progress}%` }}></div>
          </div>
          <div className="suki-progress-footer">
            <span>
              {remaining === 0 ? "Maximum stamps reached" : `${remaining} stamps remaining`}
            </span>
            <span>{`${points}/${maxPoints} points`}</span>
          </div>
        </div>
      </section>
      <section className="suki-info-section">
        <div className="suki-section-heading">
          <div>
            <span className="suki-section-label">CARD</span>
            <h4>Card Information</h4>
          </div>
        </div>
        <div className="suki-nfc-card">
          <div className="suki-nfc-icon">NFC</div>
          <div className="suki-nfc-info">
            <span>Card</span>
            <strong
              className={`suki-nfc-serial${hasCard(customer) ? "" : " suki-nfc-serial-empty"}`}
            >
              {cardSerials(customer).map((line, index) => (
                <span key={line}>
                  {index > 0 && <br />}
                  {line}
                </span>
              ))}
            </strong>
            {!customer.nfcId && cards.nfc && (
              <div className="suki-nfc-actions">
                <button
                  type="button"
                  id="linkNfcDetailButton"
                  className="secondary-button suki-nfc-link-button"
                  disabled={linking}
                  onClick={() => void linkNfc()}
                >
                  {linking ? "Scanning..." : "Link NFC Card"}
                </button>
                <small id="linkNfcDetailStatus" className="suki-nfc-link-status">
                  {linkText}
                </small>
              </div>
            )}
            {!cards.nfc && (!customer.cardCode || owner) && (
              // Replacing a card takes the old one away, which only the owner may do.
              <div className="usb-card-box">
                <button
                  className="secondary-button"
                  type="button"
                  disabled={usbWaiting}
                  onClick={() => void scanUsb()}
                >
                  {customer.cardCode ? "Replace card" : "Scan card with USB reader"}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  hidden={!usbWaiting}
                  onClick={() => usbCancel.current()}
                >
                  Cancel
                </button>
                <p aria-live="polite">{usbText}</p>
              </div>
            )}
            {customer.cardCode && owner && (
              <div className="usb-card-box">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => onConfirm("unlink-usb")}
                >
                  Remove USB card
                </button>
              </div>
            )}
          </div>
          <div
            className={`suki-nfc-status${hasCard(customer) ? " suki-nfc-status-linked" : " suki-nfc-status-unlinked"}`}
          >
            {hasCard(customer) ? "Linked" : "Not Linked"}
          </div>
        </div>
      </section>
      <section className="suki-info-section">
        <div className="suki-section-heading">
          <div>
            <span className="suki-section-label">ACTIVITY</span>
            <h4>Transaction History</h4>
          </div>
          <span className="suki-history-count">
            {`${history.length} ${history.length === 1 ? "transaction" : "transactions"}`}
          </span>
        </div>
        {history.length ? (
          <div className="suki-history-list">
            {[...history].reverse().map((entry, index) => (
              <div className="suki-history-item" key={index}>
                <div className="suki-history-icon">✓</div>
                <div className="suki-history-main">
                  <div className="suki-history-top">
                    <strong>{entry.type || "Purchase"}</strong>
                    <span>{formatSukiDate(entry.date)}</span>
                  </div>
                  <div className="suki-history-details">
                    <span>
                      Purchase:{" "}
                      <strong>
                        {/* A sale this person may not see (another cashier's) has no total. */}
                        {entry.saleId && entry.purchaseTotal === undefined
                          ? "—"
                          : formatPeso(entry.purchaseTotal)}
                      </strong>
                    </span>
                    <span>
                      Stamps: <strong>{entry.stampsEarned ?? 0}</strong>
                    </span>
                    {Number(entry.rewardUsed) > 0 && (
                      <span>
                        Reward used: <strong>{formatPeso(entry.rewardUsed)}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="suki-empty-history">
            <div className="suki-empty-history-icon">—</div>
            <strong>No transactions yet</strong>
            <span>This customer's purchases will appear here.</span>
          </div>
        )}
      </section>
      <div className="suki-detail-actions">
        {customer.nfcId && owner && (
          <button
            type="button"
            id="unlinkNfcButton"
            className="secondary-button"
            onClick={() => onConfirm("unlink-nfc")}
          >
            Unlink NFC
          </button>
        )}
        {owner && (
          <button
            type="button"
            id="deleteFromDetail"
            className="secondary-button delete-button"
            onClick={() => onConfirm("delete")}
          >
            Archive Suki
          </button>
        )}
        <button type="button" id="detailCloseButton" className="cancel-button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

function AddSuki({
  open,
  busy,
  onClose,
  onSave,
  cards,
  customers,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onSave: (customer: NewSuki) => void;
  cards: ReturnType<typeof useCardReader>;
  customers: SukiCustomer[];
}) {
  const [pendingNfc, setPendingNfc] = useState("");
  const [pendingCard, setPendingCard] = useState("");
  const [linkText, setLinkText] = useState("No NFC card linked yet.");
  const [linking, setLinking] = useState(false);
  const [usbText, setUsbText] = useState("");
  const [usbWaiting, setUsbWaiting] = useState(false);
  const usbCancel = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!open) cards.reader.cancelCapture();
  }, [open, cards.reader]);

  async function linkNfc() {
    if (!cards.nfc) {
      void scanUsb();
      return;
    }
    setLinking(true);
    setLinkText("Hold the NFC card near the back of your phone.");
    await cards.scanNfc(
      (nfcId) => {
        setLinking(false);
        if (customers.some((customer) => customer.nfcId === nfcId)) {
          setPendingNfc("");
          setLinkText("This card is already linked to an existing account.");
          return;
        }
        setPendingNfc(nfcId);
        setLinkText(`✓ NFC Card Detected · Serial Number: ${nfcId}`);
      },
      (error) => {
        setLinking(false);
        setLinkText(error);
      },
    );
  }

  // Waits for one tap on the USB reader. A card that belongs to someone else is refused here.
  async function scanUsb() {
    setUsbWaiting(true);
    setUsbText("Tap the card on the reader now.");
    const cancelled = { value: false };
    usbCancel.current = () => {
      cancelled.value = true;
      cards.reader.cancelCapture();
    };
    const code = await cards.reader.capture();
    setUsbWaiting(false);
    if (!code) {
      setUsbText(cancelled.value ? "Cancelled." : "No card was read. Try again.");
      return;
    }
    const taken = cardOwners(customers, code)[0];
    if (taken) {
      setUsbText(`This card is already registered to ${taken.name}.`);
      return;
    }
    setPendingCard(code);
    setUsbText(`Card ${code} will be saved with this customer.`);
  }

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [joined, setJoined] = useState(() => storeDateString(new Date()));
  const [touched, setTouched] = useState(false);
  const checked = checkSukiFields(name, phone);
  const valid = checked.validName && checked.validPhone && Boolean(joined);

  function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!valid) return;
    const cardsRead = [
      ...(pendingNfc ? [{ code: pendingNfc, kind: "nfc" as const }] : []),
      ...(pendingCard ? [{ code: pendingCard, kind: "usb" as const }] : []),
    ];
    onSave({
      id: crypto.randomUUID(),
      name: checked.name,
      phone: checked.phone,
      joined,
      ...(cardsRead.length ? { cards: cardsRead } : {}),
    });
  }

  return (
    <div className="suki-modal" id="addSukiModal" hidden={!open}>
      <section
        className="suki-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="addSukiTitle"
      >
        <div className="dialog-heading">
          <div>
            <div className="eyebrow">NEW CUSTOMER</div>
            <h2 id="addSukiTitle">Add a Suki</h2>
          </div>
          <button
            className="dialog-close"
            id="closeAddSuki"
            type="button"
            aria-label="Close Suki form"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <form id="addSukiForm" onSubmit={submit} noValidate>
          <label className="field-label" htmlFor="sukiName">
            Full name <span aria-hidden="true"> * </span>
            <input
              id="sukiName"
              name="name"
              type="text"
              placeholder="Juan Dela Cruz"
              autoComplete="name"
              aria-describedby="sukiNameError"
              aria-invalid={touched || name ? !checked.validName : false}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <small id="sukiNameError" hidden={!(touched || name) || checked.validName}>
              Please enter a valid name
            </small>
          </label>
          <label className="field-label" htmlFor="sukiPhone">
            Phone number <span className="optional"> (optional) </span>
            <div className="phone-input-group">
              <span className="phone-prefix" aria-hidden="true">
                +63
              </span>
              <input
                id="sukiPhone"
                name="phone"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                placeholder="9171234567"
                maxLength={11}
                aria-describedby="sukiPhoneError"
                aria-invalid={!checked.validPhone}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
              />
            </div>
            <small id="sukiPhoneError" hidden={checked.validPhone}>
              Please enter a valid PH mobile number
            </small>
          </label>
          <label className="field-label" htmlFor="sukiJoined">
            Date joined
            <input
              id="sukiJoined"
              name="joined"
              type="date"
              value={joined}
              onChange={(event) => setJoined(event.target.value)}
            />
            <small
              id="sukiJoinedError"
              className="field-error"
              hidden={!touched || Boolean(joined)}
            >
              Please select the date joined.
            </small>
          </label>
          <div className="nfc-link-box">
            <div className="nfc-link-action">
              <button
                className="nfc-link-icon-button"
                id="linkNfcButton"
                type="button"
                aria-label="Link NFC card"
                title="Link NFC card"
                disabled={linking}
                onClick={() => void linkNfc()}
              >
                <NfcLogo className="small-nfc-logo" />
              </button>
              <strong> Link NFC card </strong>
              <small id="linkStatus">{linkText}</small>
            </div>
          </div>
          <div className="usb-card-box" id="addUsbCardBox" hidden={cards.nfc}>
            <button
              className="secondary-button"
              id="addUsbCardScan"
              type="button"
              disabled={usbWaiting}
              onClick={() => void scanUsb()}
            >
              Scan card with USB reader
            </button>
            <button
              className="secondary-button"
              id="addUsbCardCancel"
              type="button"
              hidden={!usbWaiting}
              onClick={() => usbCancel.current()}
            >
              Cancel
            </button>
            <p id="addUsbCardStatus" aria-live="polite">
              {usbText}
            </p>
          </div>
          <div className="dialog-actions">
            <button className="cancel-button" id="cancelAddSuki" type="button" onClick={onClose}>
              Cancel
            </button>
            <button
              className="save-button"
              id="saveSukiButton"
              type="submit"
              disabled={busy || (touched && !valid)}
            >
              Save Suki
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

/** The "⋯" menu on a Suki card: Archive and Delete permanently. Owners only. */
function SukiCardMenu({
  name,
  busy,
  onArchive,
  onDelete,
}: {
  name: string;
  busy: boolean;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (
        event instanceof KeyboardEvent
          ? event.key === "Escape"
          : !box.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <div className="suki-card-menu" ref={box}>
      <button
        type="button"
        className="suki-card-menu-button"
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        ⋯
      </button>
      {open && (
        <div className="suki-card-menu-list" role="menu" aria-label={`Actions for ${name}`}>
          <button type="button" role="menuitem" onClick={choose(onArchive)}>
            Archive
          </button>
          <button
            type="button"
            role="menuitem"
            className="delete-action"
            onClick={choose(onDelete)}
          >
            Delete permanently
          </button>
        </div>
      )}
    </div>
  );
}
