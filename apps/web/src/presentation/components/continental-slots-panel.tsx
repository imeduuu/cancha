import { useState, type FormEvent } from "react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import type { TeamContinentalSlot } from "@cancha/core/domain/entities/continental-slot-regulation";
import { competitionIdentity } from "@cancha/core/application/services/competition-center";
import { continentalSourceCompetitions } from "@cancha/core/application/services/continental-slot-inputs";
import { continentalEntryPhaseLabels, continentalSlotRegulationFor } from "@cancha/core/domain/services/continental-slot-regulations";
import {
  assignContinentalSlot, chile4MatchContenders, confirmContinentalSlotEdition, recordChile4Match, reviewContinentalSlotEdition,
  type ContinentalSlotEditionReview,
} from "@cancha/core/application/use-cases/prepare-continental-slots";
import { useLibraryWrite } from "../library-write-context";

const statusLabels: Record<TeamContinentalSlot["status"], string> = { verified: "Verificado", provisional: "Provisional", pending: "Por definir" };
const sourceLeagues: readonly string[] = [continentalSourceCompetitions.chile.league, continentalSourceCompetitions.argentina.league, continentalSourceCompetitions.brasil.league];
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Edition prepared from the slot sheet that this closure leads to (Libertadores only, for now). */
export function continentalSlotsEdition(t: Tournament): number | undefined {
  if (competitionIdentity(t) === "conmebol-libertadores" && t.teams.some(team => team.continentalSlot)) return t.season;
  if (t.season !== undefined && sourceLeagues.includes(competitionIdentity(t)) && continentalSlotRegulationFor(t.season + 1)) return t.season + 1;
  return undefined;
}

export function ContinentalSlotsPanel({ edition, repository, universeId, disabled, onChanged, onOpen }: {
  edition: number; repository: TournamentRepository; universeId: string | null; disabled: boolean;
  onChanged: () => void; onOpen: (t: Tournament) => void;
}) {
  const runWrite = useLibraryWrite();
  const [review, setReview] = useState<ContinentalSlotEditionReview | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [slotForm, setSlotForm] = useState({ slotId: "", teamName: "", note: "", sourceUrl: "" });
  const [matchForm, setMatchForm] = useState({ winnerKey: "", note: "", sourceUrl: "" });
  const cupName = `Copa Libertadores ${edition}`;
  const created = repository.findAll().find(t => competitionIdentity(t) === "conmebol-libertadores" && t.season === edition);
  const slots = created?.teams.flatMap(team => team.continentalSlot ? [{ team, slot: team.continentalSlot }] : []) ?? [];
  const editable = slots.filter(({ slot }) => (slot.status === "pending" || !!slot.manual) && !slot.match);
  const chile4 = slots.find(({ slot }) => slot.slotId === "libertadores-chile-4");
  let contenders: { key: string; name: string }[] | undefined;
  try { contenders = created ? chile4MatchContenders(edition, universeId, repository) : undefined; } catch { contenders = undefined; }
  const assignable = editable.filter(({ slot }) => !(slot.slotId === "libertadores-chile-4" && contenders));
  const lock = disabled || busy;

  async function write(action: () => string, failure: string) {
    setBusy(true);setError("");setNotice("");
    try { let done = "";await runWrite(() => { done = action(); });onChanged();setNotice(done); return true; }
    catch (e) { setError(message(e, failure)); return false; }
    finally { setBusy(false); }
  }
  function startReview() {
    setError("");setNotice("");
    try { setReview(reviewContinentalSlotEdition({ cup: "libertadores", edition, universeId }, repository)); }
    catch (e) { setReview(null);setError(message(e, "No se pudo revisar los cupos.")); }
  }
  async function confirm() {
    if (!review) return;
    await write(() => { const saved = confirmContinentalSlotEdition(review, repository, true);
      return `Se creó la ${saved.name} con ${review.counts.verified + review.counts.provisional} clubes y ${review.counts.pending} cupos por definir.`; },
    "No se pudo crear la edición.");
    setReview(null);
  }
  async function assign(event: FormEvent) {
    event.preventDefault();
    if (!created) return;
    const ok = await write(() => { const next = assignContinentalSlot({ tournamentId: created.id, ...slotForm,
      sourceUrl: slotForm.sourceUrl.trim() || undefined, universeId }, repository);
      const label = next.teams.find(team => team.continentalSlot?.slotId === slotForm.slotId)?.continentalSlot?.label;
      return `Cupo ${label ?? ""} asignado a ${slotForm.teamName.trim()}.`; }, "No se pudo asignar el cupo.");
    if (ok) setSlotForm({ slotId: "", teamName: "", note: "", sourceUrl: "" });
  }
  async function recordMatch(event: FormEvent) {
    event.preventDefault();
    if (!created) return;
    const ok = await write(() => { recordChile4Match({ tournamentId: created.id, ...matchForm,
      sourceUrl: matchForm.sourceUrl.trim() || undefined, universeId }, repository);
      const winner = contenders?.find(c => c.key === matchForm.winnerKey)?.name, loser = contenders?.find(c => c.key !== matchForm.winnerKey)?.name;
      return `Partido por Chile 4 registrado: ${winner} va a la Libertadores y ${loser} a la Sudamericana.`; }, "No se pudo registrar el partido.");
    if (ok) setMatchForm({ winnerKey: "", note: "", sourceUrl: "" });
  }

  return <section className="continental-slots-panel" aria-labelledby="continental-slots-title">
    <h3 id="continental-slots-title">Cupos de la {cupName}</h3>
    {!created && <>
      <p>Arma la {cupName} con los clubes que clasifican según los reglamentos de cada país y los cierres {edition - 1} confirmados. Los cupos sin club quedan «Por definir» y se completan después.</p>
      {!review && <button type="button" className="btn-secondary" disabled={lock} onClick={startReview}>Preparar Libertadores {edition}</button>}
    </>}
    {review && <div aria-label={`Revisión de cupos de la ${cupName}`}>
      <p>{review.counts.verified} verificados · {review.counts.provisional} provisionales · {review.counts.pending} por definir.</p>
      {review.warnings.length > 0 && <ul className="continental-slots-warnings" aria-label="Advertencias de los cupos">{review.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
      <SlotTable caption={`Cupos revisados de la ${cupName}`} rows={review.rows.map(row => ({ id: row.slot.id, label: row.slot.label,
        club: row.club?.name, status: row.status, phase: row.slot.phase, detail: row.reasons.join(" ") }))} />
      {review.reasons.length > 0 && <details><summary>Más información</summary><ul>{review.reasons.map(r => <li key={r}>{r}</li>)}</ul></details>}
      <button type="button" className="btn-secondary" disabled={lock} onClick={() => void confirm()}>{busy ? "Creando…" : `Crear ${cupName}`}</button>
      <button type="button" className="small-action" disabled={busy} onClick={() => setReview(null)}>Cancelar revisión de cupos</button>
    </div>}
    {created && <>
      <p>{created.name}: {slots.filter(s => s.slot.status !== "pending").length} clubes asignados · {slots.filter(s => s.slot.status === "pending").length} cupos por definir.</p>
      <button type="button" className="small-action" disabled={lock} onClick={() => onOpen(created)}>Abrir {created.name}</button>
      <SlotTable caption={`Participantes de la ${created.name}`} rows={slots.map(({ team, slot }) => ({ id: slot.slotId, label: slot.label,
        club: slot.status === "pending" ? undefined : team.name, status: slot.status, phase: slot.phase,
        detail: slot.manual ? `Asignado a mano: ${slot.manual.note}${slot.manual.sourceUrl ? ` (${slot.manual.sourceUrl})` : ""}` : "" }))} />
      {chile4 && <form className="continental-slot-form" onSubmit={event => void recordMatch(event)} aria-label="Partido por Chile 4">
        <h4>Partido por Chile 4</h4>
        {chile4.slot.match && <p>Registrado: {chile4.team.name} ganó el partido.</p>}
        {contenders ? <>
          <fieldset disabled={lock}><legend>Ganador del partido único (va a la Libertadores; el otro, a la Sudamericana)</legend>
            {contenders.map(c => <label key={c.key}><input type="radio" name="chile4-winner" value={c.key} checked={matchForm.winnerKey === c.key}
              onChange={() => setMatchForm(f => ({ ...f, winnerKey: c.key }))} />{c.name}</label>)}</fieldset>
          <label>Nota del partido por Chile 4<textarea value={matchForm.note} disabled={lock} onChange={e => setMatchForm(f => ({ ...f, note: e.target.value }))} /></label>
          <label>Referencia del partido (HTTPS, opcional)<input type="url" value={matchForm.sourceUrl} disabled={lock} onChange={e => setMatchForm(f => ({ ...f, sourceUrl: e.target.value }))} /></label>
          <button type="submit" className="small-action" disabled={lock || !matchForm.winnerKey || !matchForm.note.trim()}>Registrar partido por Chile 4</button>
        </> : <p>Todavía no se sabe quiénes juegan por Chile 4: confirma el cierre de la Liga de Primera y sus copas.</p>}
      </form>}
      {assignable.length > 0 && <form className="continental-slot-form" onSubmit={event => void assign(event)} aria-label="Asignar un cupo por definir">
        <h4>Asignar un cupo por definir</h4>
        <label>Cupo<select value={slotForm.slotId} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, slotId: e.target.value }))}>
          <option value="">Selecciona un cupo</option>
          {assignable.map(({ slot, team }) => <option key={slot.slotId} value={slot.slotId}>{slot.label}{slot.manual ? ` · ${team.name}` : ""}</option>)}
        </select></label>
        <label>Club<input value={slotForm.teamName} disabled={lock} maxLength={40} onChange={e => setSlotForm(f => ({ ...f, teamName: e.target.value }))} /></label>
        <label>Nota de la asignación<textarea value={slotForm.note} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, note: e.target.value }))} /></label>
        <label>Referencia de la asignación (HTTPS, opcional)<input type="url" value={slotForm.sourceUrl} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, sourceUrl: e.target.value }))} /></label>
        <button type="submit" className="small-action" disabled={lock || !slotForm.slotId || !slotForm.teamName.trim() || !slotForm.note.trim()}>Asignar cupo</button>
      </form>}
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

function SlotTable({ caption, rows }: { caption: string; rows: readonly { id: string; label: string; club?: string; status: TeamContinentalSlot["status"];
  phase?: TeamContinentalSlot["phase"]; detail: string }[] }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}><table>
    <caption>{caption}</caption>
    <thead><tr><th scope="col">Cupo</th><th scope="col">Club</th><th scope="col">Estado</th><th scope="col">Fase</th><th scope="col">Detalle</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.club ?? "Por definir"}</td><td>{statusLabels[row.status]}</td>
      <td>{row.phase ? continentalEntryPhaseLabels[row.phase] : "Por definir"}</td><td>{row.detail}</td></tr>)}</tbody>
  </table></div>;
}
