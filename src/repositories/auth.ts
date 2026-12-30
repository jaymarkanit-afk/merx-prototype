import type { ReadResult, Subscribe, WriteResult } from "./types";

export type Role = "owner" | "cashier";

/** Someone on the staff list who is signed in. */
export type SignedInUser = { username: string; name: string; role: Role };

/** Who is using the app. signed-out has a message when the sign-in just ended for a reason. */
export type AuthState =
  { status: "signed-out"; message?: string } | { status: "signed-in"; user: SignedInUser };

/** remember keeps the person signed in after the browser closes. */
export type PasswordSignIn = { username: string; password: string; remember: boolean };

/** Signing in and out with the demo accounts. */
export interface AuthRepository {
  current(): Promise<ReadResult<AuthState>>;
  /** Whether this device kept the last sign-in after the browser closed (Remember me). */
  remembersSignIn(): boolean;
  signInWithPassword(input: PasswordSignIn): Promise<WriteResult>;
  signOut(): Promise<WriteResult>;
  subscribe: Subscribe;
}
