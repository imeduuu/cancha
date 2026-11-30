import type { ReactElement } from "react";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { navigate } from "../presentation/client-routing";

interface RenderApplicationOptions {
  /**
   * `"last-tournament"` (por defecto) simula a quien vuelve y pulsa «Continuar con…»
   * en el inicio, como hacía la apertura automática anterior. `"home"` se queda en el inicio.
   */
  start?: "last-tournament" | "home";
}

/** Startup may coordinate a migration/progression before the editor is ready. */
export async function renderApplication(element: ReactElement, { start = "last-tournament" }: RenderApplicationOptions = {}) {
  navigate("/", { replace: true });
  const view = render(element);
  await waitFor(() => {
    if (view.container.querySelector("main")?.getAttribute("aria-busy") !== "false")
      throw new Error("Application initialization is still pending");
  });
  if (start === "last-tournament") {
    const resume = view.container.querySelector<HTMLButtonElement>(".home-continue-action");
    if (resume) fireEvent.click(resume);
  }
  return view;
}
