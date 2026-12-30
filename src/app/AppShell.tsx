import "../../css/styles.css";
import "./menuIcons.css";
import { applyTheme } from "./theme";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { STORE } from "../config/store";
import { StoreName } from "./MerxWordmark";
import { formatStoreDate } from "../domain/dates";
import type { Brand } from "../repositories";
import { resetDemo } from "../repositories/demo/demoStore";
// The old card readers run on every page, as they did in the old app.
import "./cards/useCardReader";
import { useAuth } from "./auth";
import { ConfirmDialog } from "./ConfirmDialog";
import { Icon, type IconName } from "./icons";
import type { AccessDeniedState } from "./RequireRole";
import { useRepositories } from "./repositories";

export type PageName =
  "checkout" | "sales" | "inventory" | "reports" | "suki" | "settings" | "staff";

// The old menu, in its order. A page appears once it has moved to the React app.
const PAGES: {
  name: PageName;
  to: string;
  label: string;
  icon: IconName;
  className?: string;
  ownerOnly?: boolean;
  cashierOnly?: boolean;
}[] = [
  { name: "checkout", to: "/", label: "CHECKOUT", icon: "checkout" },
  // Cashiers see their own sales here instead of Reports (decided 2026-12-04).
  { name: "sales", to: "/my-sales", label: "MY SALES", icon: "sales", cashierOnly: true },
  { name: "inventory", to: "/inventory", label: "INVENTORY", icon: "inventory", ownerOnly: true },
  { name: "reports", to: "/reports", label: "REPORTS", icon: "reports", ownerOnly: true },
  { name: "suki", to: "/suki", label: "SUKI REWARDS", icon: "suki", className: "suki-link" },
  { name: "settings", to: "/settings", label: "SETTINGS", icon: "settings", ownerOnly: true },
  { name: "staff", to: "/staff", label: "STAFF", icon: "staff", ownerOnly: true },
];

/**
 * The old app's page frame: the brand, the menu and Log out, with the old classes so the old
 * styles (css/styles.css, shared by every old page) apply. As the old js/navigation.js, it shows
 * the store name and logo (src/config/store.ts), the register name, the store's date and light or dark mode from
 * Settings, and follows changes saved in Settings.
 */
export function AppShell({ active, children }: { active: PageName; children: ReactNode }) {
  const { settings } = useRepositories();
  const { state, signOut: endSession } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [askingReset, setAskingReset] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [brand, setBrand] = useState<Brand | null>(null);
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  const account = state?.status === "signed-in" ? state.user.username : null;
  const location = useLocation();
  const navigate = useNavigate();
  const accessDenied = Boolean((location.state as AccessDeniedState | null)?.accessDenied);
  useEffect(() => {
    let live = true;
    const load = () => {
      void settings.brand().then((result) => {
        if (live && result.ok) setBrand(result.value);
      });
    };
    load();
    const unsubscribe = settings.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [settings]);
  const theme = brand?.theme;
  useLayoutEffect(() => {
    if (!theme) return;
    applyTheme(theme);
  }, [theme]);
  const today = formatStoreDate(new Date(), brand?.timezone, brand?.dateFormat);

  // On success the sign-in screen opens and says the person signed out.
  async function signOut() {
    setSigningOut(true);
    setSignOutError(null);
    const result = await endSession();
    if (!result.ok) {
      setSigningOut(false);
      setSignOutError(result.message);
    }
  }

  const logOut = (className: string, id: string) => (
    <button
      className={className}
      id={id}
      type="button"
      disabled={signingOut}
      aria-busy={signingOut}
      onClick={() => void signOut()}
    >
      <Icon name="logout" size={18} className="menu-icon" />
      <span>{signingOut ? "SIGNING OUT…" : "LOG OUT"}</span>
    </button>
  );

  return (
    <div className="shell">
      <div className="shell-body">
        <header>
          <div>
            <div className="brand">
              <div className="brand-mark">
                <img src={STORE.logo} alt="" />
              </div>
              <div>
                <div className="eyebrow">{brand?.registerName || "REGISTER 01"}</div>
                <h1>
                  <StoreName />
                </h1>
              </div>
            </div>
            <button
              className="mobile-menu-button"
              type="button"
              aria-expanded={menuOpen}
              aria-controls="mainNavigation"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Icon name="menu" size={18} className="menu-icon" />
              <span>MENU</span>
            </button>
            <nav
              id="mainNavigation"
              aria-label="Main navigation"
              className={menuOpen ? "is-open" : undefined}
            >
              {PAGES.filter(
                (page) =>
                  (!page.ownerOnly || owner) &&
                  (!page.cashierOnly || !owner),
              ).map((page) => (
                <Link
                  key={page.name}
                  to={page.to}
                  className={
                    [page.className, page.name === active ? "active" : ""]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  aria-current={page.name === active ? "page" : undefined}
                >
                  <Icon name={page.icon} size={20} className="menu-icon" />
                  <span>{page.label}</span>
                </Link>
              ))}
              {/* Above Log out, in the menu on phones and in the sidebar from 900 px up. */}
              {account && (
                <details className="account-menu">
                  <summary>
                    <Icon name="account" size={20} className="menu-icon account-menu-icon" />
                    <span className="account-menu-label">ACCOUNT</span>
                    <Icon name="arrowDown" size={16} className="account-menu-arrow" />
                  </summary>
                  <div className="account-menu-panel">
                    <span>{account}</span>
                    <button type="button" onClick={() => setAskingReset(true)}>
                      Reset demo
                    </button>
                  </div>
                </details>
              )}
              {logOut("mobile-logout", "mobileLogoutButton")}
            </nav>
          </div>
          {logOut("sidebar-logout", "logoutButton")}
          <div className="date" aria-label="Current date">
            {today}
          </div>
        </header>
        {accessDenied && (
          <div className="access-denied" role="alert">
            <span>Access denied. Only the owner can open that page.</span>
            <button
              type="button"
              onClick={() => void navigate(location.pathname, { replace: true, state: null })}
            >
              Dismiss
            </button>
          </div>
        )}
        {children}
      </div>
      {askingReset && (
        <ConfirmDialog
          question={{
            title: "Reset the demo?",
            message: "The first sample products, sales, suki and settings come back.",
            details: "Everything you changed in this demo is removed.",
            confirmLabel: "Reset demo",
            cancelLabel: "Cancel",
            tone: "danger",
          }}
          onAnswer={(yes) => {
            setAskingReset(false);
            if (!yes) return;
            resetDemo();
            // A fresh start, so no page keeps what it had read before.
            window.location.assign("/");
          }}
        />
      )}
      {signOutError && (
        <ConfirmDialog
          question={{
            title: "Could not sign out",
            message: signOutError,
            confirmLabel: "Try again",
            cancelLabel: "Stay signed in",
          }}
          onAnswer={(again) => {
            setSignOutError(null);
            if (again) void signOut();
          }}
        />
      )}
    </div>
  );
}
