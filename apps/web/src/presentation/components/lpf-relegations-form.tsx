import { useState, type FormEvent } from "react";
import type { Tournament } from "@cancha/core/domain/entities/tournament";
import type { TournamentRepository } from "@cancha/core/application/ports/tournament-repository";
import { getArgentinaRelegations } from "@cancha/core/domain/services/argentina-division-transition";
import { documentedLpfRelegations, lpfRelegationContext } from "@cancha/core/domain/services/lpf-relegation-resolution";
import { recordLpfRelegations } from "@cancha/core/application/use-cases/record-lpf-relegations";
import { revokeOfficialResolution } from "@cancha/core/application/use-cases/record-official-resolution";
import { participantDisplayName } from "@cancha/core/domain/services/continental-slot-validation";
import { useLibraryWrite } from "../library-write-context";
import { lpfRelegationsCopy as copy } from "../copy";

const emptyForm = { byAverage: "", byAnnualTable: "", url: "", reference: "", verified: false };

/** Liga Profesional: shows why the relegations are not computed and records the official ones with their document. */
export function LpfRelegationsForm({ tournament, tournaments, repository, disabled, onChanged }: {
  tournament: Tournament; tournaments: readonly Tournament[]; repository: TournamentRepository; disabled: boolean; onChanged: () => void;
}) {
  const runWrite = useLibraryWrite();
  const [form, setForm] = useState(emptyForm), [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  if (!lpfRelegationContext(tournament) || tournament.season === undefined) return null;
  const relegations = getArgentinaRelegations(tournament, tournaments), documented = documentedLpfRelegations(tournament);
  if (!documented && relegations.relegated.length) return <section aria-labelledby="lpf-relegations-title">
    <h4 id="lpf-relegations-title">{copy.title(tournament.season)}</h4><p>{copy.computed}</p></section>;
  const name = (id: string) => { const team = tournament.teams.find(item => item.id === id); return team ? participantDisplayName(team) : id; };
  const lock = disabled || busy;
  async function write(action: () => void, done: string, failure: string) {
    setBusy(true);setError("");setNotice("");
    try { await runWrite(action);onChanged();setNotice(done);return true; }
    catch (e) { setError(e instanceof Error ? e.message : failure);return false; }
    finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    const saved = await write(() => { recordLpfRelegations(tournament.id, { byAverage: form.byAverage, byAnnualTable: form.byAnnualTable,
      source: { url: form.url, reference: form.reference }, verifiedByUser: form.verified }, repository); }, copy.saved, copy.failed);
    if (saved) setForm(emptyForm);
  }
  async function revoke(event: FormEvent) {
    event.preventDefault();
    if (!documented) return;
    const done = await write(() => { revokeOfficialResolution(repository.findAll().find(item => item.id === tournament.id)!,
      documented.record.id, reason, repository); }, copy.revoked, copy.revokeFailed);
    if (done) setReason("");
  }
  const clubSelect = (label: string, field: "byAverage" | "byAnnualTable") => <label>{label}
    <select value={form[field]} disabled={lock} required onChange={event => setForm({ ...form, [field]: event.target.value })}>
      <option value="">{copy.choose}</option>
      {tournament.teams.map(team => <option key={team.id} value={team.id}>{participantDisplayName(team)}</option>)}
    </select></label>;
  return <section aria-labelledby="lpf-relegations-title">
    <h4 id="lpf-relegations-title">{copy.title(tournament.season)}</h4>
    <p>{copy.intro}</p>
    {documented ? <p>{copy.recorded(name(documented.relegated[0]), name(documented.relegated[1]))} <a href={documented.record.source.url} target="_blank" rel="noreferrer">{documented.record.source.reference}</a></p>
      : relegations.pending.length > 0 && <details><summary>{copy.missing}</summary><ul>{relegations.pending.map(item => <li key={item}>{item}</li>)}</ul></details>}
    {documented && relegations.pending.length > 0 && <ul>{relegations.pending.map(item => <li key={item}>{item}</li>)}</ul>}
    <form onSubmit={event => void submit(event)}>
      {clubSelect(copy.byAverage, "byAverage")}
      {clubSelect(copy.byAnnualTable, "byAnnualTable")}
      <label>{copy.url}<input type="url" value={form.url} disabled={lock} required onChange={event => setForm({ ...form, url: event.target.value })} /></label>
      <label>{copy.reference}<input value={form.reference} disabled={lock} required onChange={event => setForm({ ...form, reference: event.target.value })} /></label>
      <label><input type="checkbox" checked={form.verified} disabled={lock} onChange={event => setForm({ ...form, verified: event.target.checked })} />{copy.verified}</label>
      <button type="submit" className="btn-secondary" disabled={lock}>{documented ? copy.replace : copy.submit}</button>
    </form>
    {documented && <form onSubmit={event => void revoke(event)}>
      <label>{copy.revokeReason}<input value={reason} disabled={lock} required onChange={event => setReason(event.target.value)} /></label>
      <button type="submit" className="small-action" disabled={lock}>{copy.revoke}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
