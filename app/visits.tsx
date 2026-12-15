"use client";

import { useEffect, useState } from "react";
import type { Visit, VisitRow } from "@/lib/notion";
import { ledger, visitCost, visitHours, type LedgerEntry } from "@/lib/visits";
import { balanceLabel, Ledger } from "./ledger";
import { Combo, dayOf, euro, hoursLabel, monthLabel, pad, shortDate, timeOf } from "./ui";

type Data = {
  configured: boolean;
  visits: VisitRow[];
  contractors: string[];
  rates?: Record<string, number>; // missing in copies cached before rates existed
  entries?: LedgerEntry[]; // idem, from before the ledger
  databaseUrl: string | null;
};

type Form = { id: string | null; contractor: string; work: string; date: string; from: string; to: string; pause: string };

// Date and time as picked, with the device's UTC offset so Notion shows the same time of day.
function toIso(date: string, time: string) {
  const offset = -new Date(`${date}T${time}`).getTimezoneOffset();
  const abs = Math.abs(offset);
  return `${date}T${time}:00${offset < 0 ? "-" : "+"}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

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
  // The contractor whose ledger is open; pay: straight to the form for a new payment
  const [account, setAccount] = useState<{ contractor: string; pay: boolean } | null>(null);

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
  const entries = data?.entries ?? [];
  const accountOf = (name: string) =>
    ledger(name, data?.visits ?? [], entries, (iso) => dayOf(new Date(iso)), rates[name]);

  if (account) {
    return (
      <Ledger
        key={account.contractor}
        contractor={account.contractor}
        account={accountOf(account.contractor)}
        rate={rates[account.contractor]}
        startPaying={account.pay}
        api={api}
        online={online}
        reload={load}
        onEditVisit={(v) => {
          setAccount({ ...account, pay: false });
          edit(v);
        }}
        onClose={() => {
          setStatus(null);
          setAccount(null);
        }}
      />
    );
  }

  // Also contractors that only have payments left, e.g. after their name was changed in Notion
  const contractors = [...new Set([...(data?.contractors ?? []), ...entries.map((e) => e.contractor)])];

  const contractorRow = (name: string) => {
    const { balance, unpriced } = accountOf(name);
    const rate: number | undefined = rates[name];
    return (
      <li key={name}>
        <div className="expense-row">
          <button className="expense-main row-button" onClick={() => setAccount({ contractor: name, pay: false })}>
            <span className="expense-title">{name} ›</span>
            <span className="expense-meta">{rate != null ? `${euro(rate)} / uur` : "Nog geen uurtarief"}</span>
          </button>
          <div className="hours-cell">
            <span className="expense-amount">{balanceLabel(balance)}</span>
            {unpriced > 0 && <span className="expense-meta">{hoursLabel(unpriced)} zonder tarief</span>}
          </div>
          <button className="secondary small" disabled={!online} onClick={() => setAccount({ contractor: name, pay: true })}>
            Betalen
          </button>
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
            <div className="hours-cell">
              <span className="expense-amount">{v.hours != null ? hoursLabel(v.hours) : "–"}</span>
              {cost != null && <span className="expense-meta">{euro(cost)}</span>}
            </div>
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

      {contractors.length > 0 && (
        <section className="overview">
          <label>Aannemers</label>
          <ul className="expenses">{contractors.map(contractorRow)}</ul>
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
