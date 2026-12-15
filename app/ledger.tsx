"use client";

import { useState } from "react";
import type { NewEntry, VisitRow } from "@/lib/notion";
import { visitCost, type EntryType, type ledger, type LedgerEntry, type LedgerLine } from "@/lib/visits";
import { dayOf, euro, hoursLabel, parseMoney, shortDate } from "./ui";

export const balanceLabel = (n: number) =>
  n > 0 ? `${euro(n)} open` : n < 0 ? `${euro(-n)} tegoed` : "Niets open";

type Form = { id: string | null; type: EntryType; amount: string; date: string; note: string };

const moneyInput = (n: number) => n.toFixed(2).replace(".", ",");

// A contractor's account: the balance, the hourly rate, and every visit, payment and addition behind it.
export function Ledger({
  contractor,
  account,
  rate,
  startPaying,
  api,
  online,
  reload,
  onEditVisit,
  onClose,
}: {
  contractor: string;
  account: ReturnType<typeof ledger>;
  rate?: number;
  startPaying: boolean;
  api: (path: string, init?: RequestInit) => Promise<any>;
  online: boolean;
  reload: () => Promise<void>;
  onEditVisit: (v: VisitRow) => void;
  onClose: () => void;
}) {
  const { lines, balance, unpriced } = account;
  // A new payment starts at everything that's open; lower it to pay a part
  const newPayment = (): Form => ({
    id: null,
    type: "Betaling",
    amount: balance > 0 ? moneyInput(balance) : "",
    date: dayOf(new Date()),
    note: "",
  });

  const [form, setForm] = useState<Form | null>(() => (startPaying ? newPayment() : null));
  const [rateValue, setRateValue] = useState<string | null>(null); // null while not editing
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  // Runs a change and then refreshes the balance. Returns whether the change was saved.
  async function change(path: string, init: RequestInit, failed: string) {
    setBusy(true);
    setStatus(null);
    try {
      await api(path, { headers: { "content-type": "application/json" }, ...init });
    } catch {
      setStatus(`❌ ${failed}, probeer opnieuw`);
      setBusy(false);
      return false;
    }
    await reload();
    setBusy(false);
    return true;
  }

  async function saveRate(e: React.FormEvent) {
    e.preventDefault();
    const body = JSON.stringify({ contractor, rate: parseMoney(rateValue ?? "") });
    if (await change("/api/contractors", { method: "PUT", body }, "Uurtarief opslaan mislukt")) setRateValue(null);
  }

  async function remove(entry: LedgerEntry) {
    if (!confirm(`${entry.type} van ${euro(entry.amount)} verwijderen?`)) return;
    await change(`/api/ledger?id=${encodeURIComponent(entry.id)}`, { method: "DELETE" }, "Verwijderen mislukt");
  }

  if (form) {
    const amount = parseMoney(form.amount);
    const valid = amount != null && amount > 0;
    const signed = (type: EntryType, n: number) => (type === "Betaling" ? -n : n);
    const before = lines.find((l) => l.entry && l.entry.id === form.id)?.change ?? 0;
    const after = valid ? Math.round((balance - before + signed(form.type, amount)) * 100) / 100 : null;

    async function save(e: React.FormEvent) {
      e.preventDefault();
      if (!form || !valid) return;
      const entry: NewEntry = { id: form.id, contractor, type: form.type, amount, date: form.date, note: form.note };
      if (await change("/api/ledger", { method: "POST", body: JSON.stringify(entry) }, "Opslaan mislukt")) setForm(null);
    }

    return (
      <form className="review" onSubmit={save}>
        <h1>{contractor}</h1>
        {status && <p className="status">{status}</p>}
        <div className="tabs">
          {(["Betaling", "Bijtelling"] as const).map((type) => (
            <button
              key={type}
              type="button"
              className={type === form.type ? "tab on" : "tab"}
              aria-pressed={type === form.type}
              disabled={busy}
              onClick={() => {
                // The suggested amount only makes sense for a payment
                const suggested = !form.id && balance > 0 && form.amount === moneyInput(balance);
                setForm({ ...form, type, amount: type === "Bijtelling" && suggested ? "" : form.amount });
              }}
            >
              {type}
            </button>
          ))}
        </div>
        <section>
          <label htmlFor="entry-amount">Bedrag (€)</label>
          <input
            id="entry-amount"
            inputMode="decimal"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            required
          />
          <p className="hint">
            Nu: {balanceLabel(Math.round((balance - before) * 100) / 100)}
            {after != null && ` · Hierna: ${balanceLabel(after)}`}
          </p>
        </section>
        <section>
          <label htmlFor="entry-date">Datum</label>
          <input
            id="entry-date"
            type="date"
            value={form.date}
            onChange={(e) => setForm({ ...form, date: e.target.value })}
            required
          />
        </section>
        <section>
          <label htmlFor="entry-note">Notitie</label>
          <input
            id="entry-note"
            value={form.note}
            onChange={(e) => setForm({ ...form, note: e.target.value })}
            placeholder={form.type === "Betaling" ? "Bv. voorschot, cash" : "Bv. materiaal"}
            maxLength={2000}
          />
        </section>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setForm(null)} disabled={busy}>
            Annuleren
          </button>
          <button className="primary" disabled={busy || !online || !valid}>
            {busy ? "Opslaan…" : valid ? `Opslaan · ${euro(amount)}` : "Vul een bedrag in"}
          </button>
        </div>
      </form>
    );
  }

  const row = (line: LedgerLine) => {
    const { visit, entry } = line;
    const settled = !!visit?.paid;
    const cost = visit ? visitCost(visit, rate) : null;
    const title = visit
      ? visit.work || "Werfbezoek"
      : entry.note || entry.type;
    const meta = [
      shortDate(line.date),
      visit ? visit.hours != null && hoursLabel(visit.hours) : entry.note && entry.type,
      settled && "al betaald",
    ];
    const shown = settled ? cost : line.change;
    return (
      <li key={(visit ?? entry).id}>
        <div className="expense-row">
          <button
            className="expense-main row-button"
            disabled={!online || busy}
            onClick={() => {
              setStatus(null);
              if (visit) onEditVisit(visit);
              else setForm({ id: entry.id, type: entry.type, amount: moneyInput(entry.amount), date: entry.date, note: entry.note });
            }}
          >
            <span className="expense-title">{title}</span>
            <span className="expense-meta">{meta.filter(Boolean).join(" · ")}</span>
          </button>
          <div className="hours-cell">
            <span className={entry?.type === "Betaling" ? "expense-amount deducted" : "expense-amount"}>
              {shown == null ? "–" : settled ? euro(shown) : `${shown < 0 ? "−" : "+"} ${euro(Math.abs(shown))}`}
            </span>
            <span className="expense-meta">Saldo {euro(line.balance)}</span>
          </div>
          {entry && (
            <button className="icon-button" aria-label="Verwijderen" disabled={!online || busy} onClick={() => remove(entry)}>
              ✕
            </button>
          )}
        </div>
      </li>
    );
  };

  const newRate = parseMoney(rateValue ?? "");

  return (
    <>
      <button className="back" onClick={onClose}>
        ‹ Werfuren
      </button>
      <h1>{contractor}</h1>
      <div className="balance">
        <strong>{balanceLabel(balance)}</strong>
        {rateValue == null ? (
          <button
            className="row-button"
            disabled={!online || busy}
            onClick={() => setRateValue(rate != null ? String(rate).replace(".", ",") : "")}
          >
            {rate != null ? `${euro(rate)} / uur ✎` : "Uurtarief instellen ✎"}
          </button>
        ) : (
          <form className="rate-form" onSubmit={saveRate}>
            <input
              autoFocus
              inputMode="decimal"
              placeholder="€ / uur"
              aria-label={`Uurtarief van ${contractor}`}
              value={rateValue}
              onChange={(e) => setRateValue(e.target.value)}
            />
            <button className="primary small" disabled={!online || busy || (newRate != null && !(newRate >= 0))}>
              Opslaan
            </button>
            <button type="button" className="icon-button" aria-label="Annuleren" disabled={busy} onClick={() => setRateValue(null)}>
              ✕
            </button>
          </form>
        )}
        {unpriced > 0 && (
          <p className="hint">{hoursLabel(unpriced)} zonder tarief, die tellen nog niet mee in het saldo.</p>
        )}
      </div>
      {!online && <p className="offline-note">📴 Offline. Boeken kan zodra je weer online bent.</p>}
      {status && <p className="status">{status}</p>}
      <div className="row">
        <button className="primary" disabled={!online || busy} onClick={() => setForm(newPayment())}>
          − Betaling
        </button>
        <button
          className="secondary"
          disabled={!online || busy}
          onClick={() => setForm({ ...newPayment(), type: "Bijtelling", amount: "" })}
        >
          + Bijtelling
        </button>
      </div>
      <section className="overview ledger">
        <label>Verrichtingen</label>
        {lines.length ? (
          <ul className="expenses">{[...lines].reverse().map(row)}</ul>
        ) : (
          <p className="hint">Nog geen bezoeken of betalingen.</p>
        )}
      </section>
    </>
  );
}
