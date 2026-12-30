import loginCss from "../../../css/login.css?inline";
import { applyTheme } from "../../app/theme";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { STORE } from "../../config/store";
import { StoreName } from "../../app/MerxWordmark";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import type { Brand } from "../../repositories";
import signInCss from "./signIn.css?inline";

const CSS = `${loginCss}\n${signInCss}`;

// The last brand each app read, so moving between sign-in screens does not flash the defaults.
const lastBrand = new WeakMap<object, Brand>();

/**
 * The frame of every sign-in screen: the old login page's centered card (css/login.css), with
 * the store's logo and name (src/config/store.ts) and the register above it. Light or dark mode
 * is this device's own setting, so it always applies.
 */
export function AuthLayout({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  usePageStyle("sign-in-page", CSS);
  const { settings } = useRepositories();
  const [brand, setBrand] = useState<Brand | null>(() => lastBrand.get(settings) ?? null);
  useEffect(() => {
    let live = true;
    void settings.brand().then((result) => {
      if (!result.ok) return;
      lastBrand.set(settings, result.value);
      if (live) setBrand(result.value);
    });
    return () => {
      live = false;
    };
  }, [settings]);
  const theme = brand?.theme;
  useLayoutEffect(() => {
    if (!theme) return;
    applyTheme(theme);
  }, [theme]);

  return (
    <main className="login-page">
      <header className="login-brand">
        <div className="brand-mark">
          <img src={STORE.logo} alt="" />
        </div>
        <div className="eyebrow">{brand?.registerName || "REGISTER 01"}</div>
        <h1>
          <StoreName />
        </h1>
      </header>
      <section className="login-card" aria-labelledby="authTitle">
        <h2 id="authTitle">{title}</h2>
        {intro && <p className="login-intro">{intro}</p>}
        {children}
      </section>
    </main>
  );
}

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

/** While the app asks who is signed in. */
export function Checking({ children }: { children: ReactNode }) {
  return (
    <p className="auth-checking" role="status">
      <Spinner />
      {children}
    </p>
  );
}

/** An error (read out at once) or a note (read out when the reader is free). */
export function Notice({
  tone,
  title,
  children,
}: {
  tone: "error" | "info";
  title?: string;
  children: ReactNode;
}) {
  return (
    <p className={`auth-notice is-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <span className="auth-notice-icon" aria-hidden="true">
        {tone === "error" ? "!" : "✓"}
      </span>
      <span>
        {title && <span className="auth-notice-title">{title}</span>}
        {children}
      </span>
    </p>
  );
}
