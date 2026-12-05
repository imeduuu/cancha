// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { notFoundCopy } from "./copy";
import { isKnownAppPath } from "./known-routes";
import { NotFoundPage } from "./not-found-page";

describe("NotFoundPage", () => {
  it("tiene un h1, una sola acción que vuelve al inicio y el título de la pestaña", () => {
    render(<NotFoundPage />);
    expect(screen.getByRole("heading", { level: 1, name: notFoundCopy.title })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: notFoundCopy.homeAction })).toHaveAttribute("href", "/");
    expect(screen.getByText(notFoundCopy.description)).toBeInTheDocument();
    expect(document.title).toBe(notFoundCopy.documentTitle);
  });
});

describe("isKnownAppPath", () => {
  it.each(["/", "/torneos", "/torneos/nuevo", "/cuenta/", "/torneos/a/tabla", "/torneos/a/herramientas/sorteos", "/share/AbCdEfGhIjKlMnOpQrStUv"])(
    "%s es una ruta de la web", path => expect(isKnownAppPath(path)).toBe(true));
  it.each(["/robots.txt", "/index.html", "/x", "/torneos/a/b", "/torneos//tabla", "/share/corto", "/torneos/a/tabla/b"])(
    "%s no lo es", path => expect(isKnownAppPath(path)).toBe(false));
});
