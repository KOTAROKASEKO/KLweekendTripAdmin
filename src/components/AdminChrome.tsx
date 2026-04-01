"use client";

import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

const STORAGE_KEY = "destinations-admin-secret";

type AdminSecretContextValue = {
  secret: string;
  setSecret: (value: string) => void;
};

const AdminSecretContext = createContext<AdminSecretContextValue>({
  secret: "",
  setSecret: () => {},
});

export function useAdminSecret() {
  return useContext(AdminSecretContext);
}

export function AdminChrome({ children }: { children: React.ReactNode }) {
  const [secret, setSecretState] = useState("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      setSecretState(sessionStorage.getItem(STORAGE_KEY) ?? "");
    } catch {
      setSecretState("");
    }
    setHydrated(true);
  }, []);

  const setSecret = useCallback((value: string) => {
    setSecretState(value);
    try {
      if (value) {
        sessionStorage.setItem(STORAGE_KEY, value);
      } else {
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <AdminSecretContext.Provider value={{ secret, setSecret }}>
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-[var(--background)]/90 px-4 py-3 backdrop-blur-md dark:border-zinc-800">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-5 text-sm font-medium">
            <Link
              href="/"
              className="text-zinc-800 hover:text-zinc-950 hover:underline dark:text-zinc-200 dark:hover:text-white"
            >
              Import
            </Link>
            <Link
              href="/destinations"
              className="text-zinc-800 hover:text-zinc-950 hover:underline dark:text-zinc-200 dark:hover:text-white"
            >
              Destinations
            </Link>
          </nav>
          <label className="flex min-w-[220px] max-w-md flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-2">
            <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
              Admin secret
            </span>
            <input
              type="password"
              autoComplete="off"
              placeholder="If ADMIN_IMPORT_SECRET is set on the server"
              value={hydrated ? secret : ""}
              onChange={(e) => setSecret(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </AdminSecretContext.Provider>
  );
}
