import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { AuthState, ReadResult, WriteResult } from "../repositories";
import { useRepositories } from "./repositories";

type AuthValue = {
  /** null while the first check is running. */
  state: AuthState | null;
  /** Why the last check failed, such as no connection. */
  error: string | null;
  refresh: () => Promise<void>;
  /** Signs out, then checks again. The sign-in screen then says the person signed out. */
  signOut: () => Promise<WriteResult>;
  /** True after signOut() worked, until someone signs in again. */
  justSignedOut: boolean;
};

const AuthContext = createContext<AuthValue | null>(null);

/** Knows who is signed in, and checks again whenever the sign-in changes. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const { auth } = useRepositories();
  const [state, setState] = useState<AuthState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [justSignedOut, setJustSignedOut] = useState(false);

  const apply = useCallback((result: ReadResult<AuthState>) => {
    if (result.ok) {
      setState(result.value);
      setError(null);
      if (result.value.status !== "signed-out") setJustSignedOut(false);
    } else {
      setState((current) => current ?? { status: "signed-out" });
      setError(result.message);
    }
  }, []);

  const refresh = useCallback(async () => {
    apply(await auth.current());
  }, [auth, apply]);

  const signOut = useCallback(async () => {
    const result = await auth.signOut();
    if (result.ok) {
      setJustSignedOut(true);
      setState({ status: "signed-out" });
      setError(null);
      await refresh();
    }
    return result;
  }, [auth, refresh]);

  useEffect(() => {
    let live = true;
    const check = () => {
      void auth.current().then((result) => {
        if (live) apply(result);
      });
    };
    check();
    const unsubscribe = auth.subscribe(check);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [auth, apply]);

  return (
    <AuthContext value={{ state, error, refresh, signOut, justSignedOut }}>{children}</AuthContext>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider
export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth needs an AuthProvider above it.");
  return value;
}
