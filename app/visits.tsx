"use client";

import { useEffect, useState } from "react";
import type { Visit, VisitRow } from "@/lib/notion";
import { visitCost, visitHours } from "@/lib/visits";
import { Combo, euro, monthLabel, parseMoney, shortDate } from "./ui";

type Data = {
  configured: boolean;
  visits: VisitRow[];
  contractors: string[];
  rates?: Record<string, number>; // missing in copies cached before rates existed
  databaseUrl: string | null;
};

type Form = { id: string | null; contractor: string; work: string; date: string; from: string; to: string; pause: string };

const pad = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Date and time as picked, with the device's UTC offset so Notion shows the same time of day.
function toIso(date: string, time: string) {
  const offset = -new Date(`${date}T${time}`).getTimezoneOffset();
  const abs = Math.abs(offset);
  return `${date}T${time}:00${offset < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const hoursLabel = (n: number) => `${n.toLocaleString("nl-NL", { maximumFractionDigits: 2 })} u`;

export function Visits({
  api,
  online,
}: {
  api: (path: string, init?: RequestInit) => Promise<any>;
  online: boolean;
}) {
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState<{ contractor: string; value: string } | null>(null);
  const [busy, setBusy] = useState(false); // saving a rate or a payment

  const load = () =>
    api("/api/visits")
      .then(setData)
      .catch(() => setStatus("❌ Kon de werfbezoeken niet laden"));

  useEffect(() => {
    load();
  }, [online]);

  function startNew() {
    const now = new Date();
    setStatus(null);
    setForm({ id: null, contractor: "", work: "", date: dayOf(now), from: timeOf(now), to: "", pause: "" });
  }

  // leaving: fill in the current time as the end, for someone who is about to leave the site
  function edit(v: VisitRow, leaving = false) {
    const start = new Date(v.start);
    const to = leaving ? timeOf(new Date()) : v.end ? timeOf(new Date(v.end)) : "";
    setStatus(null);
    setForm({
      id: v.id,
      contractor: v.contractor,
      work: v.work,
      date: dayOf(start),
      from: timeOf(start),
      to,
      pause: v.pause ? String(v.pause) : "",
    });
  }

  async function remove(v: VisitRow) {
    if (!confirm(`Bezoek van ${v.contractor} verwijderen?`)) return;
    setData((d) => d && { ...d, visits: d.visits.filter((x) => x.id !== v.id) });
    try {
      await api(`/api/visits?id=${encodeURIComponent(v.id)}`, { method: "DELETE" });
    } catch {
      setStatus("❌ Verwijderen mislukt");
      load();
    }
  }

  const send = (path: string, method: string, body: unknown) =>
    api(path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  async function saveRate(e: React.FormEvent) {
    e.preventDefault();
    if (!rateForm) return;
    setBusy(true);
    setStatus(null);
    try {
      await send("/api/contractors", "PUT", { contractor: rateForm.contractor, rate: parseMoney(rateForm.value) });
      setRateForm(null);
      await load();
    } catch {
      setStatus("❌ Uurtarief opslaan mislukt, probeer opnieuw");
    } finally {
      setBusy(false);
    }
  }

  async function mark(visits: VisitRow[], paid: boolean) {
    setBusy(true);
    setStatus(null);
    try {
      await send("/api/visits", "PATCH", { ids: visits.map((v) => v.id), paid });
    } catch {
      setStatus("❌ Betaling bijwerken mislukt, probeer opnieuw");
    }
    // Also after a failure: part of the visits may have been updated
    await load();
    setBusy(false);
  }

  if (form) {
    const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value });
    const start = toIso(form.date || dayOf(new Date()), form.from || "00:00");
    const pause = Math.max(0, Number(form.pause) || 0);
    const hours = form.to ? visitHours(start, toIso(form.date || dayOf(new Date()), form.to), pause) : null;
    const invalid = hours != null && hours <= 0;
    const contractor = form.contractor.trim();
    const newContractor = !!contractor && !data?.contractors.includes(contractor);

    async function save(e: React.FormEvent) {
      e.preventDefault();
      if (!form) return;
      setSaving(true);
      const visit: Visit = {
        id: form.id,
        contractor,
        work: form.work,
        start,
        end: form.to ? toIso(form.date, form.to) : null,
        pause,
      };
      try {
        await api("/api/visits", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(visit),
        });
        setForm(null);
        setStatus("✓ Opgeslagen in Notion");
        load();
      } catch {
        setStatus("❌ Opslaan mislukt, probeer opnieuw");
      } finally {
        setSaving(false);
      }
    }

    return (
      <form className="review" onSubmit={save}>
        <h1>{form.id ? "Werfbezoek aanpassen" : "Nieuw werfbezoek"}</h1>
        {status && <p className="status">{status}</p>}
        <section>
          <label>Aannemer {newContractor && <span className="badge">nieuw</span>}</label>
          <Combo
            options={data?.contractors ?? []}
            value={form.contractor}
            onChange={(contractor) => setForm({ ...form, contractor })}
          />
        </section>
        <section>
          <label>Werk</label>
          <input value={form.work} onChange={set("work")} placeholder="Wat is er gedaan?" />
        </section>
        <section>
          <label>Datum</label>
          <input type="date" value={form.date} onChange={set("date")} required />
        </section>
        <div className="row">
          <section>
            <label>Start</label>
            <input type="time" value={form.from} onChange={set("from")} required />
          </section>
          <section>
            <label>Einde</label>
            <input type="time" value={form.to} onChange={set("to")} />
          </section>
        </div>
        <section>
          <label>Pauze (minuten)</label>
          <input type="number" min="0" inputMode="numeric" value={form.pause} onChange={set("pause")} />
          <p className="hint">Laat Einde leeg zolang de aannemer nog op de werf is.</p>
        </section>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setForm(null)} disabled={saving}>
            Annuleren
          </button>
          <button className="primary" disabled={saving || !online || !contractor || invalid}>
            {saving
              ? "Opslaan…"
              : !contractor
                ? "Vul een aannemer in"
                : invalid
                  ? "Einde moet na de start liggen"
                  : hours != null
                    ? `Opslaan · ${hoursLabel(hours)}`
                    : "Opslaan als op de werf"}
          </button>
        </div>
      </form>
    );
  }

  const rates = data?.rates ?? {};

  const contractorRow = (name: string) => {
    const rate: number | undefined = rates[name];
    const finished = data!.visits.filter((v) => v.end && v.contractor === name);
    const open = finished.filter((v) => !v.paid);
    const paid = finished.filter((v) => v.paid);
    const hours = (list: VisitRow[]) => hoursLabel(list.reduce((sum, v) => sum + (v.hours ?? 0), 0));
    const openCost = rate != null ? euro(open.reduce((sum, v) => sum + (visitCost(v, rate) ?? 0), 0)) : null;

    if (rateForm?.contractor === name) {
      const value = parseMoney(rateForm.value);
      return (
        <li key={name}>
          <form className="expense-row rate-form" onSubmit={saveRate}>
            <span className="expense-main expense-title">{name}</span>
            <input
              autoFocus
              inputMode="decimal"
              placeholder="€ / uur"
              aria-label={`Uurtarief van ${name}`}
              value={rateForm.value}
              onChange={(e) => setRateForm({ contractor: name, value: e.target.value })}
            />
            <button className="primary small" disabled={!online || busy || (value != null && !(value >= 0))}>
              Opslaan
            </button>
            <button type="button" className="icon-button" aria-label="Annuleren" disabled={busy} onClick={() => setRateForm(null)}>
              ✕
            </button>
          </form>
        </li>
      );
    }

    return (
      <li key={name}>
        <div className="expense-row">
          <button
            className="expense-main row-button"
            disabled={!online || busy}
            onClick={() => setRateForm({ contractor: name, value: rate != null ? String(rate).replace(".", ",") : "" })}
          >
            <span className="expense-title">{name}</span>
            <span className="expense-meta">{rate != null ? `${euro(rate)} / uur ✎` : "Uurtarief instellen ✎"}</span>
          </button>
          <div className="hours-cell">
            <span className="expense-amount">
              {open.length ? `${openCost ?? hours(open)} open` : "Niets open"}
            </span>
            <span className="expense-meta">
              {[open.length > 0 && openCost && `${hours(open)} open`, `${hours(paid)} betaald`].filter(Boolean).join(" · ")}
            </span>
          </div>
          {open.length > 0 && (
            <button
              className="secondary small"
              disabled={!online || busy}
              onClick={() => {
                const what = [hours(open), openCost].filter(Boolean).join(" · ");
                const note = rate == null ? "\n\nEr is nog geen uurtarief ingesteld, dus er wordt geen bedrag bewaard." : "";
                if (confirm(`Alle open uren van ${name} (${what}) als betaald markeren?${note}`)) mark(open, true);
              }}
            >
              Betaald
            </button>
          )}
        </div>
      </li>
    );
  };

  const row = (v: VisitRow) => {
    const start = new Date(v.start);
    const when = `${shortDate(dayOf(start))} · ${timeOf(start)}${v.end ? `–${timeOf(new Date(v.end))}` : ""}`;
    const cost = visitCost(v, rates[v.contractor]);
    return (
      <li key={v.id}>
        <div className="expense-row">
          <button className="expense-main row-button" disabled={!online} onClick={() => edit(v)}>
            <span className="expense-title">{v.contractor || "Onbekende aannemer"}</span>
            <span className="expense-meta">{[when, v.work].filter(Boolean).join(" · ")}</span>
          </button>
          {v.end ? (
            <>
              <div className="hours-cell">
                <span className="expense-amount">{v.hours != null ? hoursLabel(v.hours) : "–"}</span>
                {cost != null && <span className="expense-meta">{euro(cost)}</span>}
              </div>
              <button
                className={v.paid ? "paid-toggle on" : "paid-toggle"}
                aria-pressed={!!v.paid}
                aria-label="Betaald"
                disabled={!online || busy}
                onClick={() => mark([v], !v.paid)}
              >
                {v.paid ? "✓ Betaald" : "Open"}
              </button>
            </>
          ) : (
            <button className="secondary small" disabled={!online} onClick={() => edit(v, true)}>
              Vertrek
            </button>
          )}
          <button className="icon-button" aria-label="Verwijderen" disabled={!online} onClick={() => remove(v)}>
            ✕
          </button>
        </div>
      </li>
    );
  };

  const onSite = data?.visits.filter((v) => !v.end) ?? [];
  const months = new Map<string, VisitRow[]>();
  for (const v of data?.visits ?? []) {
    if (!v.end) continue;
    const key = dayOf(new Date(v.start)).slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), v]);
  }

  return (
    <>
      <h1>Werfuren</h1>
      {!online && <p className="offline-note">📴 Offline. Bezoeken toevoegen of aanpassen kan zodra je weer online bent.</p>}
      {data && !data.configured ? (
        <p className="hint">
          De Notion-database voor werfbezoeken is nog niet ingesteld (NOTION_VISITS_DATA_SOURCE_ID, zie de README).
        </p>
      ) : (
        <button className="primary big" disabled={!online || !data} onClick={startNew}>
          ➕ Werfbezoek
        </button>
      )}
      {status && <p className="status">{status}</p>}

      {onSite.length > 0 && (
        <section className="overview">
          <label>Nu op de werf</label>
          <ul className="expenses">{onSite.map(row)}</ul>
        </section>
      )}

      {!!data?.contractors.length && (
        <section className="overview">
          <label>Aannemers</label>
          <ul className="expenses">{data.contractors.map(contractorRow)}</ul>
        </section>
      )}

      <section className="overview">
        <label>Bezoeken</label>
        {data === null ? (
          <p className="hint">{online ? "Laden…" : "Offline: nog geen opgeslagen overzicht."}</p>
        ) : months.size === 0 ? (
          <p className="hint">Nog geen afgeronde bezoeken.</p>
        ) : (
          [...months].map(([key, items]) => {
            const total = (list: VisitRow[]) => list.reduce((sum, v) => sum + (v.hours ?? 0), 0);
            const contractors = [...new Set(items.map((v) => v.contractor))];
            return (
              <div key={key} className="month-group">
                <div className="month-head">
                  <span>{monthLabel(key)}</span>
                  <span>{hoursLabel(total(items))}</span>
                </div>
                <p className="contractor-totals">
                  {contractors
                    .map((c) => `${c || "Onbekend"}: ${hoursLabel(total(items.filter((v) => v.contractor === c)))}`)
                    .join(" · ")}
                </p>
                <ul className="expenses">{items.map(row)}</ul>
              </div>
            );
          })
        )}
        {data?.databaseUrl && (
          <a className="secondary table-link" href={data.databaseUrl} target="_blank" rel="noreferrer">
            📊 Open tabel in Notion ↗
          </a>
        )}
      </section>
    </>
  );
}
