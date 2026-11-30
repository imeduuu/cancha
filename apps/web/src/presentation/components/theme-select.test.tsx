// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyThemePreference, readThemePreference, themePreferenceKey, writeThemePreference,
} from "../../infrastructure/persistence/theme-preference";
import { ThemeSelect } from "./theme-select";

const root = () => document.documentElement;

beforeEach(() => { localStorage.clear(); root().removeAttribute("data-theme"); });
afterEach(cleanup);

describe("preferencia de tema", () => {
  it("usa el del sistema si no hay elección o el valor guardado no es válido", () => {
    expect(readThemePreference()).toBe("system");
    localStorage.setItem(themePreferenceKey, "sepia");
    expect(readThemePreference()).toBe("system");
  });

  it("guarda claro y oscuro, y elegir el del sistema borra la clave", () => {
    writeThemePreference("dark");
    expect(localStorage.getItem(themePreferenceKey)).toBe("dark");
    expect(readThemePreference()).toBe("dark");
    writeThemePreference("system");
    expect(localStorage.getItem(themePreferenceKey)).toBeNull();
  });

  it("fija data-theme sólo para claro u oscuro", () => {
    applyThemePreference("light");
    expect(root().dataset.theme).toBe("light");
    applyThemePreference("system");
    expect(root().hasAttribute("data-theme")).toBe(false);
  });

  it("no falla si el almacenamiento no está disponible", () => {
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
    expect(readThemePreference(broken)).toBe("system");
    expect(() => writeThemePreference("dark", broken)).not.toThrow();
  });
});

describe("ThemeSelect", () => {
  it("ofrece Sistema, Claro y Oscuro, y recuerda la elección", () => {
    render(<ThemeSelect />);
    const select = screen.getByRole("combobox", { name: "Tema" });
    expect([...(select as HTMLSelectElement).options].map(option => option.text)).toEqual(["Sistema", "Claro", "Oscuro"]);
    expect(select).toHaveValue("system");

    fireEvent.change(select, { target: { value: "light" } });
    expect(root().dataset.theme).toBe("light");
    expect(localStorage.getItem(themePreferenceKey)).toBe("light");

    fireEvent.change(select, { target: { value: "system" } });
    expect(root().hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem(themePreferenceKey)).toBeNull();
  });

  it("arranca con la elección guardada y sigue los cambios de otra pestaña", () => {
    localStorage.setItem(themePreferenceKey, "dark");
    render(<ThemeSelect />);
    const select = screen.getByRole("combobox", { name: "Tema" });
    expect(select).toHaveValue("dark");
    expect(root().dataset.theme).toBe("dark");

    localStorage.setItem(themePreferenceKey, "light");
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: themePreferenceKey, newValue: "light" })); });
    expect(select).toHaveValue("light");
    expect(root().dataset.theme).toBe("light");
  });
});
