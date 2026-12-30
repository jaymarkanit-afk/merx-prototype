import { createContext, useContext, type ReactNode } from "react";
import type { Repositories } from "../repositories";

// Screens get their data through this, so they never know which version is behind it.
const RepositoriesContext = createContext<Repositories | null>(null);

export function RepositoriesProvider({
  repositories,
  children,
}: {
  repositories: Repositories;
  children: ReactNode;
}) {
  return <RepositoriesContext value={repositories}>{children}</RepositoriesContext>;
}

// eslint-disable-next-line react-refresh/only-export-components -- the hook belongs with its provider
export function useRepositories(): Repositories {
  const repositories = useContext(RepositoriesContext);
  if (!repositories) throw new Error("useRepositories needs a RepositoriesProvider above it.");
  return repositories;
}
