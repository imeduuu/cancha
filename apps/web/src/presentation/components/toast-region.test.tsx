// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, toastDurationMs, useToast, type Notify } from "./toast-region";
import { EmptyState } from "./empty-state";
import { LoadingSkeleton } from "./loading-skeleton";

function renderWithToasts() {
  let notify: Notify | null = null;
  function Probe() {
    notify = useToast();
    return null;
  }
  render(<ToastProvider><Probe /></ToastProvider>);
  return (message: string, tone?: "success" | "error") => act(() => notify?.(message, tone));
}

describe("avisos breves", () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it("anuncia los avisos en una región aria-live siempre presente", () => {
    const notify = renderWithToasts();
    const region = document.querySelector(".toast-region");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toBeEmptyDOMElement();

    notify("Resultado guardado.");
    expect(screen.getByRole("status")).toHaveTextContent("Resultado guardado.");
    expect(region).toContainElement(screen.getByRole("status"));
  });

  it("los éxitos se cierran solos, se pausan con el foco y un éxito nuevo reemplaza al anterior", () => {
    vi.useFakeTimers();
    const notify = renderWithToasts();
    notify("Se simularon 4 partidos.");
    notify("Resultado guardado.");
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.queryByText("Se simularon 4 partidos.")).not.toBeInTheDocument();

    fireEvent.focus(screen.getByRole("button", { name: "Cerrar aviso" }));
    act(() => vi.advanceTimersByTime(toastDurationMs * 2));
    expect(screen.getByText("Resultado guardado.")).toBeInTheDocument();

    fireEvent.blur(screen.getByRole("button", { name: "Cerrar aviso" }));
    act(() => vi.advanceTimersByTime(toastDurationMs));
    expect(screen.queryByText("Resultado guardado.")).not.toBeInTheDocument();
  });

  it("los errores usan role=alert, no se cierran solos y se pueden cerrar", () => {
    vi.useFakeTimers();
    const notify = renderWithToasts();
    notify("No se pudo guardar el resultado.", "error");
    notify("Resultado guardado.");
    act(() => vi.advanceTimersByTime(toastDurationMs * 3));
    expect(screen.getByRole("alert")).toHaveTextContent("No se pudo guardar el resultado.");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("no muestra avisos vacíos ni duplica el mismo error", () => {
    const notify = renderWithToasts();
    notify("   ");
    notify("Sin conexión.", "error");
    notify("Sin conexión.", "error");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("fuera de un ToastProvider useToast devuelve null", () => {
    let notify: Notify | null | undefined;
    function Probe() { notify = useToast(); return null; }
    render(<Probe />);
    expect(notify).toBeNull();
  });
});

describe("estados de carga y vacíos", () => {
  afterEach(cleanup);
  it("el esqueleto anuncia la carga y oculta las barras decorativas", () => {
    const { container } = render(<LoadingSkeleton label="Cargando partidos…" variant="table" rows={2} />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando partidos…");
    expect(container.querySelector(".loading-skeleton")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelector(".loading-skeleton-rows")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll(".skeleton-row")).toHaveLength(2);
  });

  it("el estado vacío ofrece una acción sugerida", () => {
    const onClick = vi.fn();
    render(<EmptyState title="Sin torneos" description="Crea uno para empezar." action={{ label: "Crear torneo", onClick }} />);
    expect(screen.getByRole("heading", { name: "Sin torneos" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Crear torneo" }));
    expect(onClick).toHaveBeenCalledOnce();
  });
});
