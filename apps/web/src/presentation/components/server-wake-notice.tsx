import { useSyncExternalStore } from "react";
import { serverWakeStatus } from "../../infrastructure/api/server-wake";
import { serverWakeCopy } from "../copy";

/**
 * Aviso mientras la API despierta (ver `server-wake.ts`). La región está siempre
 * montada con `aria-live="polite"` para que el lector de pantalla anuncie el texto
 * al aparecer. No usa `role="status"`: ese rol es de los avisos breves y las
 * pruebas esperan uno solo a la vez.
 */
export function ServerWakeNotice() {
  const waking = useSyncExternalStore(serverWakeStatus.subscribe, serverWakeStatus.isWaking, () => false);
  return (
    <div className="server-wake-region" aria-live="polite" aria-atomic="true">
      {waking ? <p className="server-wake-notice">{serverWakeCopy.waking}</p> : null}
    </div>
  );
}
