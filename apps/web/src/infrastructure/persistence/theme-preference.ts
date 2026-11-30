/**
 * Preferencia de tema de la interfaz (v1.1): "system" sigue a prefers-color-scheme;
 * "light" y "dark" fijan <html data-theme>. Es una preferencia de este navegador:
 * no forma parte de la biblioteca (`sportingStorageKeys`), del respaldo ni de la cuenta.
 */
export const themePreferenceKey = "cancha.theme";
export const themePreferences = ["system", "light", "dark"] as const;
export type ThemePreference = typeof themePreferences[number];

type ThemeStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === "string" && (themePreferences as readonly string[]).includes(value);
}

export function readThemePreference(storage: ThemeStorage | null = browserStorage()): ThemePreference {
  try {
    const value = storage?.getItem(themePreferenceKey);
    return isThemePreference(value) ? value : "system";
  } catch {
    return "system";
  }
}

/** Guarda la elección; "system" borra la clave. Si el almacenamiento falla, el tema se aplica igual en esta pestaña. */
export function writeThemePreference(preference: ThemePreference, storage: ThemeStorage | null = browserStorage()): void {
  try {
    if (preference === "system") storage?.removeItem(themePreferenceKey);
    else storage?.setItem(themePreferenceKey, preference);
  } catch {
    // Sin almacenamiento (modo privado, cuota): la elección dura hasta recargar.
  }
}

export function applyThemePreference(preference: ThemePreference, root: HTMLElement | null = browserRoot()): void {
  if (!root) return;
  if (preference === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", preference);
}

function browserStorage(): ThemeStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function browserRoot(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.documentElement;
}
