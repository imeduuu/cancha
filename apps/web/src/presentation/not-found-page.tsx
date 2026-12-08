import { useEffect } from "react";
import { ThemeSelect } from "./components/theme-select";
import { notFoundCopy } from "./copy";

/** Ruta desconocida: cabecera mínima, un h1 y una sola acción (volver al inicio). */
export function NotFoundPage() {
  useEffect(() => { document.title = notFoundCopy.documentTitle; }, []);
  return <main className="page-shell">
    <header className="topbar">
      <a className="brand" href="/" aria-label="Cancha, inicio">
        <span className="brand-mark" aria-hidden="true" />
        <span>cancha<span className="brand-period">.</span></span>
      </a>
      <div className="topbar-actions"><ThemeSelect /></div>
    </header>
    <section className="not-found" aria-labelledby="not-found-title">
      <p className="eyebrow">{notFoundCopy.eyebrow}</p>
      <h1 id="not-found-title">{notFoundCopy.title}</h1>
      <p>{notFoundCopy.description}</p>
      <a className="primary-button" href="/">{notFoundCopy.homeAction}</a>
    </section>
  </main>;
}
