import settingsCss from "../../../css/settings.css?inline";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { AppShell } from "../../app/AppShell";
import { useAuth } from "../../app/auth";
import { ConfirmDialog, type ConfirmQuestion } from "../../app/ConfirmDialog";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import type {
  AccessRequest,
  Role,
  SignedInUser,
  StaffMember,
  WriteResult,
} from "../../repositories";
import { confirmError, newPasswordError } from "../auth/validation";
import staffCss from "./staff.css?inline";

const ROLE_NAMES: Record<Role, string> = { owner: "Owner", cashier: "Cashier" };

/** The Settings page's look (css/settings.css), and the Staff page's own table, cards and badges. */
const CSS = `${settingsCss}\n${staffCss}`;

const BADGES = {
  owner: "Owner",
  cashier: "Cashier",
  active: "Active",
  pending: "Pending",
  removed: "Removed",
} as const;

function Badge({ kind }: { kind: keyof typeof BADGES }) {
  return <span className={`badge badge-${kind}`}>{BADGES[kind]}</span>;
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
}

const matches = (query: string, ...fields: string[]) => {
  const words = query.trim().toLowerCase();
  return !words || fields.some((field) => field.toLowerCase().includes(words));
};

/**
 * Who works here, and who is asking to:
 * - An owner manages their own store's cashiers: removes them, adds them back, resets their
 *   password.
 * - Nobody changes an owner here, and nobody acts on themselves.
 */
export function StaffPage() {
  usePageStyle("settings-page", CSS);
  const { state } = useAuth();
  if (state?.status !== "signed-in") return null;
  return (
    <AppShell active="staff">
      <StaffWorkspace me={state.user} />
    </AppShell>
  );
}

type Status = { tone: "ok" | "error"; text: string } | null;
type Pending = { question: ConfirmQuestion; then: () => Promise<void> } | null;

function StaffWorkspace({ me }: { me: SignedInUser }) {
  const { staff } = useRepositories();
  const [people, setPeople] = useState<StaffMember[] | null>(null);
  const [requests, setRequests] = useState<AccessRequest[] | null>(null);
  const [status, setStatus] = useState<Status>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<Pending>(null);
  const [resetting, setResetting] = useState<StaffMember | null>(null);

  const fetchBoth = useCallback(() => Promise.all([staff.list(), staff.requests()]), [staff]);
  const show = useCallback((...[list, asked]: Awaited<ReturnType<typeof fetchBoth>>) => {
    if (list.ok) setPeople(list.value);
    if (asked.ok) setRequests(asked.value);
    const failed = !list.ok ? list : !asked.ok ? asked : null;
    if (failed) setStatus({ tone: "error", text: failed.message });
  }, []);

  useEffect(() => {
    let live = true;
    void fetchBoth().then((both) => {
      if (live) show(...both);
    });
    return () => {
      live = false;
    };
  }, [fetchBoth, show]);

  /** Runs a change, says how it went, and reloads both lists either way. */
  async function act(work: () => Promise<WriteResult>, done: string) {
    setBusy(true);
    setStatus(null);
    const result = await work();
    setBusy(false);
    setStatus(result.ok ? { tone: "ok", text: done } : { tone: "error", text: result.message });
    const both = await fetchBoth();
    show(...both);
    if (!result.ok) setStatus({ tone: "error", text: result.message });
    return result.ok;
  }

  const myAccount = me.username;
  // An owner manages their store's cashiers, never themselves.
  const canManage = (role: Role, username: string) => username !== myAccount && role === "cashier";

  const decide = async (request: AccessRequest, approve: boolean) => {
    const message = approve
      ? `${request.name} is approved as ${ROLE_NAMES[request.role]}.`
      : `${request.name}'s request is rejected.`;
    await act(() => staff.decide(request.userId, approve), message);
  };

  const askReject = (request: AccessRequest) =>
    setConfirming({
      question: {
        title: `Reject ${request.name}?`,
        message: `${request.account} will not get access. They can ask again later.`,
        confirmLabel: "Reject",
        cancelLabel: "Cancel",
        tone: "danger",
      },
      then: async () => {
        await decide(request, false);
      },
    });

  const askRemove = (person: StaffMember) =>
    setConfirming({
      question: {
        title: `Remove ${person.name || person.username}?`,
        message: `${person.username} loses access on their next click, even if signed in now.`,
        details: "Past sales still show their name. Add back restores them.",
        confirmLabel: "Remove",
        cancelLabel: "Keep",
        tone: "danger",
      },
      then: async () => {
        await act(
          () => staff.save(person.username, false),
          `${person.name || person.username} is removed.`,
        );
      },
    });

  const cashierRequests = (requests ?? []).filter(
    (request) => request.role === "cashier" && matches(query, request.name, request.account),
  );
  const shown = (people ?? []).filter((person) => matches(query, person.name, person.username));

  return (
    <main className="workspace settings-workspace staff-workspace">
      <div className="settings-heading">
        <div>
          <div className="eyebrow">TEAM AND ACCESS</div>
          <h2>Staff</h2>
          <p>
            Approve cashiers who asked to join with your store code, and manage your cashiers.
            Owners are fixed: nobody changes them here.
          </p>
        </div>
      </div>

      {status && (
        <p
          className={`settings-status staff-status${status.tone === "error" ? " settings-status-error" : ""}`}
          role={status.tone === "error" ? "alert" : "status"}
        >
          {status.text}
        </p>
      )}

      <label className="settings-search">
        <span className="sr-only">Search staff</span>
        <input
          type="search"
          placeholder="Search by name, username or email..."
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      <section className="settings-cards staff-cards" aria-label="Staff and requests">
        <RequestsCard
          title="Pending cashier requests"
          help="People who asked to join with your store code. They have no access until approved."
          requests={requests === null ? null : cashierRequests}
          empty={query ? "No cashier requests match." : "No cashier requests are waiting."}
          busy={busy}
          mine={myAccount}
          onApprove={(request) => void decide(request, true)}
          onReject={askReject}
        />

        <article className="settings-card staff-card" aria-labelledby="staffListTitle">
          <h3 id="staffListTitle">Staff</h3>
          {!people ? (
            <p className="settings-help">Loading staff…</p>
          ) : shown.length === 0 ? (
            <p className="staff-empty">{query ? "Nobody matches." : "No staff yet."}</p>
          ) : (
            <table className="staff-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Username or email</th>
                  <th scope="col">Role</th>
                  <th scope="col">Status</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((person) => (
                  <StaffRow
                    key={person.username}
                    person={person}
                    me={person.username === myAccount}
                    canManage={canManage(person.role, person.username)}
                    busy={busy}
                    onRemove={() => askRemove(person)}
                    onAddBack={() =>
                      void act(
                        () => staff.save(person.username, true),
                        `${person.name || person.username} is back on the staff list.`,
                      )
                    }
                    onReset={() => setResetting(person)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </article>

      </section>

      {confirming && (
        <ConfirmDialog
          question={confirming.question}
          onAnswer={(yes) => {
            const next = confirming;
            setConfirming(null);
            if (yes) void next.then();
          }}
        />
      )}
      {resetting && (
        <ResetPasswordDialog
          person={resetting}
          onClose={() => setResetting(null)}
          onSaved={(account) =>
            setStatus({
              tone: "ok",
              text: `The password for ${account} is changed, and they are signed out everywhere. Tell them the new one in person.`,
            })
          }
        />
      )}
    </main>
  );
}

function RequestsCard({
  title,
  help,
  requests,
  empty,
  busy,
  mine,
  onApprove,
  onReject,
}: {
  title: string;
  help: string;
  requests: AccessRequest[] | null;
  empty: string;
  busy: boolean;
  mine: string;
  onApprove: (request: AccessRequest) => void;
  onReject: (request: AccessRequest) => void;
}) {
  const id = useId();
  return (
    <article className="settings-card staff-card" aria-labelledby={id}>
      <h3 id={id}>
        {title}
        {requests && requests.length > 0 && (
          <span className="staff-count" aria-hidden="true">
            {requests.length}
          </span>
        )}
      </h3>
      <p className="settings-help">{help}</p>
      {!requests ? (
        <p className="settings-help">Loading requests…</p>
      ) : requests.length === 0 ? (
        <p className="staff-empty">{empty}</p>
      ) : (
        <ul className="request-list">
          {requests.map((request) => {
            const own = mine === request.account;
            return (
              <li key={request.userId} className="request-row">
                <div className="request-who">
                  <strong>{request.name}</strong>
                  <span className="staff-account">{request.account}</span>
                </div>
                <div className="request-meta">
                  <Badge kind={request.role} /> <Badge kind="pending" />
                  <span className="request-date">Asked {shortDate(request.requestedAt)}</span>
                </div>
                <div className="staff-actions">
                  {own ? (
                    <span className="staff-note">Your own request</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="settings-button-primary"
                        disabled={busy}
                        aria-label={`Approve ${request.name}`}
                        onClick={() => onApprove(request)}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className="settings-button-secondary staff-reject"
                        disabled={busy}
                        aria-label={`Reject ${request.name}`}
                        onClick={() => onReject(request)}
                      >
                        Reject
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

function StaffRow({
  person,
  me,
  canManage,
  busy,
  onRemove,
  onAddBack,
  onReset,
}: {
  person: StaffMember;
  me: boolean;
  canManage: boolean;
  busy: boolean;
  onRemove: () => void;
  onAddBack: () => void;
  onReset: () => void;
}) {
  const who = person.name || person.username;
  return (
    <tr className={person.active ? undefined : "is-removed"}>
      <td data-label="Name">
        <strong>{person.name || "—"}</strong>
      </td>
      <td data-label="Username or email">
        <span className="staff-account">{person.username}</span>
      </td>
      <td data-label="Role">
        <Badge kind={person.role} />
      </td>
      <td data-label="Status">
        {!person.active ? (
          <Badge kind="removed" />
        ) : (
          <Badge kind="active" />
        )}
      </td>
      <td data-label="Actions">
        <div className="staff-actions">
          {me ? (
            <span className="staff-note">You</span>
          ) : !canManage ? (
            <span className="staff-note">Owners are fixed</span>
          ) : (
            <>
              {person.active && (
                <button
                  type="button"
                  className="settings-button-secondary"
                  disabled={busy}
                  aria-label={`Reset password for ${who}`}
                  onClick={onReset}
                >
                  Reset password
                </button>
              )}
              {person.active ? (
                <button
                  type="button"
                  className="settings-button-danger"
                  disabled={busy}
                  aria-label={`Remove ${who}`}
                  onClick={onRemove}
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  className="settings-button-secondary"
                  disabled={busy}
                  aria-label={`Add back ${who}`}
                  onClick={onAddBack}
                >
                  Add back
                </button>
              )}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

/** A new password for a cashier, typed twice, in the old dialog's look. */
function ResetPasswordDialog({
  person,
  onClose,
  onSaved,
}: {
  person: StaffMember;
  onClose: () => void;
  onSaved: (account: string) => void;
}) {
  const { staff } = useRepositories();
  const id = useId();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [shown, setShown] = useState(false);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const identity = { username: person.username, name: person.name };
  const errors = tried
    ? { password: newPasswordError(password, identity), confirm: confirmError(password, confirm) }
    : {};

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (newPasswordError(password, identity) || confirmError(password, confirm)) return;
    setSaving(true);
    setProblem(null);
    const result = await staff.resetPassword(person.username, password);
    setSaving(false);
    if (!result.ok) {
      setProblem(result.message);
      return;
    }
    onSaved(person.username);
    onClose();
  }

  return (
    <div
      className="confirm-dialog-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        className="confirm-dialog staff-reset-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}Title`}
        noValidate
        onSubmit={(event) => void save(event)}
      >
        <div className="confirm-dialog-heading">
          <h2 id={`${id}Title`}>Reset password for {person.username}</h2>
        </div>
        <p>
          Their sign-ins on every device end. Tell them the new password in person; they can sign in
          with it right away.
        </p>
        <div className="staff-field">
          <label htmlFor={`${id}New`}>New password</label>
          <input
            id={`${id}New`}
            type={shown ? "text" : "password"}
            autoComplete="new-password"
            autoFocus
            value={password}
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={`${id}Password`}
            onChange={(event) => setPassword(event.target.value)}
          />
          <small
            id={`${id}Password`}
            className={errors.password ? "staff-field-error" : "staff-note"}
          >
            {errors.password ?? "At least 8 characters, with letters and numbers."}
          </small>
        </div>
        <div className="staff-field">
          <label htmlFor={`${id}Again`}>Confirm password</label>
          <input
            id={`${id}Again`}
            type={shown ? "text" : "password"}
            autoComplete="new-password"
            value={confirm}
            aria-invalid={errors.confirm ? true : undefined}
            aria-describedby={`${id}Confirm`}
            onChange={(event) => setConfirm(event.target.value)}
          />
          <small id={`${id}Confirm`} className="staff-field-error">
            {errors.confirm}
          </small>
        </div>
        <label className="staff-show">
          <input
            type="checkbox"
            checked={shown}
            onChange={(event) => setShown(event.target.checked)}
          />{" "}
          Show passwords
        </label>
        {problem && (
          <p className="staff-field-error" role="alert">
            {problem}
          </p>
        )}
        <div className="confirm-dialog-actions">
          <button type="button" className="confirm-dialog-button is-cancel" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="confirm-dialog-button is-confirm" disabled={saving}>
            {saving ? "Saving…" : "Set new password"}
          </button>
        </div>
      </form>
    </div>
  );
}
