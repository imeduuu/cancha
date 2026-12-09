import { useSyncExternalStore } from "react";

/** `/torneos/` is `/torneos`: a trailing slash never names another screen. */
export function canonicalPath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.replace(/\/+$/, "") || "/" : pathname;
}

/** Reads the address bar and drops a trailing slash from it, keeping the query and the hash. */
function readPath(): string {
  const { pathname, search, hash } = window.location;
  const canonical = canonicalPath(pathname);
  if (canonical !== pathname) window.history.replaceState(window.history.state, "", `${canonical}${search}${hash}`);
  return canonical;
}

let currentPath = typeof window === "undefined" ? "/" : readPath();
const listeners = new Set<() => void>();

function publishPath() {
  currentPath = readPath();
  listeners.forEach((listener) => listener());
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", publishPath);
}

export function navigate(path: string, options: { replace?: boolean } = {}) {
  if (path === currentPath) return;
  if (options.replace) window.history.replaceState(null, "", path);
  else window.history.pushState(null, "", path);
  publishPath();
}

export function usePathname() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => currentPath,
    () => "/",
  );
}

export function tournamentPath(id: string, section = "resumen") {
  return `/torneos/${encodeURIComponent(id)}/${section}`;
}


/** The tournament a `/torneos/<id>…` route names, if any. */
export function routeTournamentId(pathname: string): string | undefined {
  const [root, id] = canonicalPath(pathname).split("/").filter(Boolean);
  if (root !== "torneos" || !id || id === "nuevo") return undefined;
  try { return decodeURIComponent(id); } catch { return id; }
}
