import { useEffect, useState } from "react";
import {
  applyThemePreference, isThemePreference, readThemePreference, themePreferenceKey, themePreferences,
  writeThemePreference, type ThemePreference,
} from "../../infrastructure/persistence/theme-preference";
import { themeCopy } from "../copy";

/** Selector de tema de la cabecera (Sistema / Claro / Oscuro). Recuerda la elección y la sigue entre pestañas. */
export function ThemeSelect() {
  const [preference, setPreference] = useState<ThemePreference>(() => readThemePreference());
  useEffect(() => { applyThemePreference(preference); }, [preference]);
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === themePreferenceKey || event.key === null) setPreference(readThemePreference());
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);
  return <label className="theme-select">
    <span className="sr-only">{themeCopy.label}</span>
    <select value={preference} onChange={event => {
      const next = event.currentTarget.value;
      if (!isThemePreference(next)) return;
      writeThemePreference(next);
      setPreference(next);
    }}>
      {themePreferences.map(option => <option key={option} value={option}>{themeCopy.options[option]}</option>)}
    </select>
  </label>;
}
