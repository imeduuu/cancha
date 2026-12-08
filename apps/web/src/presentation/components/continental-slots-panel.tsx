import { useState, type FormEvent } from "react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import type { ContinentalCup } from "@cancha/core/domain/entities/continental-plan";
import type { TeamContinentalSlot } from "@cancha/core/domain/entities/continental-slot-regulation";
import { competitionIdentity } from "@cancha/core/application/services/competition-center";
import { continentalSourceCompetitions } from "@cancha/core/application/services/continental-slot-inputs";
import { continentalEntryPhaseLabels, continentalSlotRegulationFor } from "@cancha/core/domain/services/continental-slot-regulations";
import {
  assignContinentalSlot, chile4MatchContenders, confirmContinentalSlotEdition, recordChile4Match, reviewContinentalSlotEdition,
  type ContinentalSlotEditionReview,
} from "@cancha/core/application/use-cases/prepare-continental-slots";
import { useLibraryWrite } from "../library-write-context";
import { continentalSlotsCopy as copy } from "../copy";

const cups: readonly ContinentalCup[] = ["libertadores", "sudamericana"];
const sourceLeagues: readonly string[] = [continentalSourceCompetitions.chile.league, continentalSourceCompetitions.argentina.league, continentalSourceCompetitions.brasil.league];
const message = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const isChile4 = (slotId: string) => slotId.endsWith("-chile-4");

/**
 * Editions prepared from the slot sheet that this closure leads to: both cups from a national league closure,
 * or the cup of an edition already prepared (with slots).
 */
export function continentalSlotsTargets(t: Tournament): { edition: number; cups: readonly ContinentalCup[] } | undefined {
  const identity = competitionIdentity(t);
  const own = cups.find(cup => identity === `conmebol-${cup}`);
  if (own && t.season !== undefined && t.teams.some(team => team.continentalSlot)) return { edition: t.season, cups: [own] };
  if (t.season !== undefined && sourceLeagues.includes(identity) && continentalSlotRegulationFor(t.season + 1)) return { edition: t.season + 1, cups };
  return undefined;
}

export function ContinentalSlotsPanel({ cup, edition, repository, universeId, disabled, onChanged, onOpen }: {
  cup: ContinentalCup; edition: number; repository: TournamentRepository; universeId: string | null; disabled: boolean;
  onChanged: () => void; onOpen: (t: Tournament) => void;
}) {
  const runWrite = useLibraryWrite();
  const [review, setReview] = useState<ContinentalSlotEditionReview | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [slotForm, setSlotForm] = useState({ slotId: "", teamName: "", note: "", sourceUrl: "" });
  const [matchForm, setMatchForm] = useState({ winnerKey: "", note: "", sourceUrl: "" });
  const cupName = `${copy.cupName[cup]} ${edition}`, titleId = `continental-slots-title-${cup}`;
  const created = repository.findAll().find(t => competitionIdentity(t) === `conmebol-${cup}` && t.season === edition);
  const slots = created?.teams.flatMap(team => team.continentalSlot ? [{ team, slot: team.continentalSlot }] : []) ?? [];
  const editable = slots.filter(({ slot }) => (slot.status === "pending" || !!slot.manual) && !slot.match);
  const chile4 = slots.find(({ slot }) => isChile4(slot.slotId));
  let contenders: { key: string; name: string }[] | undefined;
  try { contenders = created ? chile4MatchContenders(edition, universeId, repository) : undefined; } catch { contenders = undefined; }
  const assignable = editable.filter(({ slot }) => !(isChile4(slot.slotId) && contenders));
  const lock = disabled || busy;

  async function write(action: () => string, failure: string) {
    setBusy(true);setError("");setNotice("");
    try { let done = "";await runWrite(() => { done = action(); });onChanged();setNotice(done); return true; }
    catch (e) { setError(message(e, failure)); return false; }
    finally { setBusy(false); }
  }
  function startReview() {
    setError("");setNotice("");
    try { setReview(reviewContinentalSlotEdition({ cup, edition, universeId }, repository)); }
    catch (e) { setReview(null);setError(message(e, copy.reviewFailed)); }
  }
  async function confirm() {
    if (!review) return;
    await write(() => { const saved = confirmContinentalSlotEdition(review, repository, true);
      return copy.created(saved.name, review.counts.verified + review.counts.provisional, review.counts.pending); },
    copy.createFailed);
    setReview(null);
  }
  async function assign(event: FormEvent) {
    event.preventDefault();
    if (!created) return;
    const ok = await write(() => { const next = assignContinentalSlot({ tournamentId: created.id, ...slotForm,
      sourceUrl: slotForm.sourceUrl.trim() || undefined, universeId }, repository);
      const label = next.teams.find(team => team.continentalSlot?.slotId === slotForm.slotId)?.continentalSlot?.label;
      return copy.assign.done(label ?? "", slotForm.teamName.trim()); }, copy.assign.failed);
    if (ok) setSlotForm({ slotId: "", teamName: "", note: "", sourceUrl: "" });
  }
  async function recordMatch(event: FormEvent) {
    event.preventDefault();
    if (!created) return;
    const ok = await write(() => { recordChile4Match({ tournamentId: created.id, ...matchForm,
      sourceUrl: matchForm.sourceUrl.trim() || undefined, universeId }, repository);
      const winner = contenders?.find(c => c.key === matchForm.winnerKey)?.name, loser = contenders?.find(c => c.key !== matchForm.winnerKey)?.name;
      return copy.chile4.done(winner, loser); }, copy.chile4.failed);
    if (ok) setMatchForm({ winnerKey: "", note: "", sourceUrl: "" });
  }

  return <section className="continental-slots-panel" aria-labelledby={titleId}>
    <h3 id={titleId}>{copy.title(cupName)}</h3>
    {!created && <>
      <p>{copy.intro(cupName, edition - 1)}</p>
      {!review && <button type="button" className="btn-secondary" disabled={lock} onClick={startReview}>{copy.prepare(copy.shortName[cup], edition)}</button>}
    </>}
    {review && <div aria-label={copy.reviewLabel(cupName)}>
      <p>{copy.counts(review.counts.verified, review.counts.provisional, review.counts.pending)}</p>
      {review.warnings.length > 0 && <ul className="continental-slots-warnings" aria-label={copy.warnings}>{review.warnings.map(w => <li key={w}>{w}</li>)}</ul>}
      <SlotTable caption={copy.reviewTable(cupName)} rows={review.rows.map(row => ({ id: row.slot.id, label: row.slot.label,
        club: row.club?.name, status: row.status, phase: row.slot.phase, detail: row.reasons.join(" ") }))} />
      {review.reasons.length > 0 && <details><summary>{copy.moreInformation}</summary><ul>{review.reasons.map(r => <li key={r}>{r}</li>)}</ul></details>}
      <button type="button" className="btn-secondary" disabled={lock} onClick={() => void confirm()}>{busy ? copy.creating : copy.create(cupName)}</button>
      <button type="button" className="small-action" disabled={busy} onClick={() => setReview(null)}>{copy.cancelReview}</button>
    </div>}
    {created && <>
      <p>{copy.summary(created.name, slots.filter(s => s.slot.status !== "pending").length, slots.filter(s => s.slot.status === "pending").length)}</p>
      <button type="button" className="small-action" disabled={lock} onClick={() => onOpen(created)}>{copy.open(created.name)}</button>
      <SlotTable caption={copy.participants(created.name)} rows={slots.map(({ team, slot }) => ({ id: slot.slotId, label: slot.label,
        club: slot.status === "pending" ? undefined : team.name, status: slot.status, phase: slot.phase,
        detail: slot.manual ? copy.manualDetail(slot.manual.note, slot.manual.sourceUrl) : "" }))} />
      {chile4 && <form className="continental-slot-form" onSubmit={event => void recordMatch(event)} aria-label={copy.chile4.title}>
        <h4>{copy.chile4.title}</h4>
        {chile4.slot.match && <p>{copy.chile4.recorded[cup](chile4.team.name)}</p>}
        {contenders ? <>
          <fieldset disabled={lock}><legend>{copy.chile4.winner}</legend>
            {contenders.map(c => <label key={c.key}><input type="radio" name={`chile4-winner-${cup}`} value={c.key} checked={matchForm.winnerKey === c.key}
              onChange={() => setMatchForm(f => ({ ...f, winnerKey: c.key }))} />{c.name}</label>)}</fieldset>
          <label>{copy.chile4.note}<textarea value={matchForm.note} disabled={lock} onChange={e => setMatchForm(f => ({ ...f, note: e.target.value }))} /></label>
          <label>{copy.chile4.reference}<input type="url" value={matchForm.sourceUrl} disabled={lock} onChange={e => setMatchForm(f => ({ ...f, sourceUrl: e.target.value }))} /></label>
          <button type="submit" className="small-action" disabled={lock || !matchForm.winnerKey || !matchForm.note.trim()}>{copy.chile4.submit}</button>
        </> : <p>{copy.chile4.unknown}</p>}
      </form>}
      {assignable.length > 0 && <form className="continental-slot-form" onSubmit={event => void assign(event)} aria-label={copy.assign.title}>
        <h4>{copy.assign.title}</h4>
        <label>{copy.assign.slot}<select value={slotForm.slotId} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, slotId: e.target.value }))}>
          <option value="">{copy.assign.choose}</option>
          {assignable.map(({ slot, team }) => <option key={slot.slotId} value={slot.slotId}>{slot.label}{slot.manual ? ` · ${team.name}` : ""}</option>)}
        </select></label>
        <label>{copy.assign.club}<input value={slotForm.teamName} disabled={lock} maxLength={40} onChange={e => setSlotForm(f => ({ ...f, teamName: e.target.value }))} /></label>
        <label>{copy.assign.note}<textarea value={slotForm.note} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, note: e.target.value }))} /></label>
        <label>{copy.assign.reference}<input type="url" value={slotForm.sourceUrl} disabled={lock} onChange={e => setSlotForm(f => ({ ...f, sourceUrl: e.target.value }))} /></label>
        <button type="submit" className="small-action" disabled={lock || !slotForm.slotId || !slotForm.teamName.trim() || !slotForm.note.trim()}>{copy.assign.submit}</button>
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
    <thead><tr><th scope="col">{copy.columns.slot}</th><th scope="col">{copy.columns.club}</th><th scope="col">{copy.columns.status}</th>
      <th scope="col">{copy.columns.phase}</th><th scope="col">{copy.columns.detail}</th></tr></thead>
    <tbody>{rows.map(row => <tr key={row.id}><th scope="row">{row.label}</th><td>{row.club ?? copy.pending}</td><td>{copy.status[row.status]}</td>
      <td>{row.phase ? continentalEntryPhaseLabels[row.phase] : copy.pending}</td><td>{row.detail}</td></tr>)}</tbody>
  </table></div>;
}
