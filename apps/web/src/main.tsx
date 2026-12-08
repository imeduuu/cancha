import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./presentation/app";
import { PublicTournament } from "./presentation/public-tournament";
import { NotFoundPage } from "./presentation/not-found-page";
import { isKnownAppPath } from "./presentation/known-routes";
import "./styles.css";
import { applyThemePreference, readThemePreference } from "./infrastructure/persistence/theme-preference";

// Antes del primer render, para no mostrar un instante el tema equivocado.
applyThemePreference(readThemePreference());

const shareMatch = /^\/share\/([A-Za-z0-9_-]{20,})\/?$/.exec(window.location.pathname);
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {shareMatch ? <PublicTournament token={shareMatch[1]} />
      // La web sólo navega entre rutas conocidas: una desconocida sólo llega al cargar la página.
      : isKnownAppPath(window.location.pathname) ? <App /> : <NotFoundPage />}
  </React.StrictMode>,
);
