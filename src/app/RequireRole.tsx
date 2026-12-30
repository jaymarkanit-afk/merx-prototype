import type { ReactNode } from "react";
import { Navigate } from "react-router";
import type { Role } from "../repositories";
import { useAuth } from "./auth";

/** Router state that makes Checkout say "Access denied" (see AppShell). */
export type AccessDeniedState = { accessDenied: true };

/**
 * Shows a page only to signed-in staff, and owner pages only to owners. A cashier who opens an
 * owner page (Inventory, Reports, Settings, Staff) is sent to Checkout, which says "Access denied".
 */
export function RequireRole({
  role = "cashier",
  children,
}: {
  role?: Role;
  children: ReactNode;
}) {
  const { state } = useAuth();
  if (!state) return <p>Checking who is signed in…</p>;
  if (state.status !== "signed-in") return <Navigate to="/sign-in" replace />;
  if (role === "owner" && state.user.role !== "owner") {
    const denied: AccessDeniedState = { accessDenied: true };
    return <Navigate to="/" replace state={denied} />;
  }
  return children;
}
