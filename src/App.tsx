import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { AuthProvider } from "./app/auth";
import { RepositoriesProvider } from "./app/repositories";
import { RequireRole } from "./app/RequireRole";
import { useAppZoom } from "./app/zoom";
// Listens for Back before the router starts, so Settings can ask before unsaved changes are lost.
import "./features/settings/historyGuard";
import { SignInPage } from "./features/auth/SignInPage";
import { CheckoutPage } from "./features/checkout/CheckoutPage";
import type { Repositories } from "./repositories";

// Checkout and Sign in are in the first download. The other pages load when first opened.
const ReportsPage = lazy(async () => ({
  default: (await import("./features/reports/ReportsPage")).ReportsPage,
}));
const MySalesPage = lazy(async () => ({
  default: (await import("./features/sales/MySalesPage")).MySalesPage,
}));
const StaffPage = lazy(async () => ({
  default: (await import("./features/staff/StaffPage")).StaffPage,
}));
const SukiPage = lazy(async () => ({
  default: (await import("./features/suki/SukiPage")).SukiPage,
}));
const InventoryPage = lazy(async () => ({
  default: (await import("./features/inventory/InventoryPage")).InventoryPage,
}));
const SettingsPage = lazy(async () => ({
  default: (await import("./features/settings/SettingsPage")).SettingsPage,
}));

const anyone = (page: ReactNode) => <RequireRole>{page}</RequireRole>;
const ownerOnly = (page: ReactNode) => <RequireRole role="owner">{page}</RequireRole>;

function AppRoutes() {
  useAppZoom();
  return (
    <Suspense
      fallback={
        <p className="page-loading" role="status">
          Loading…
        </p>
      }
    >
      <Routes>
        <Route path="/sign-in" element={<SignInPage />} />
        <Route path="/" element={anyone(<CheckoutPage />)} />
        <Route path="/my-sales" element={anyone(<MySalesPage />)} />
        <Route path="/suki" element={anyone(<SukiPage />)} />
        <Route path="/reports" element={ownerOnly(<ReportsPage />)} />
        <Route path="/inventory" element={ownerOnly(<InventoryPage />)} />
        {/* Each part of Settings has its own address, /settings/store and so on (sections.ts). */}
        <Route path="/settings/*" element={ownerOnly(<SettingsPage />)} />
        <Route path="/staff" element={ownerOnly(<StaffPage />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App({ repositories }: { repositories: Repositories }) {
  return (
    <RepositoriesProvider repositories={repositories}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </RepositoriesProvider>
  );
}
