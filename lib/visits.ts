import type { VisitRow } from "@/lib/notion";

// Worked hours of a site visit, shared by the form (live preview) and the server (what lands in Notion).
export const visitHours = (start: string, end: string, pause: number) =>
  Math.round(((Date.parse(end) - Date.parse(start)) / 3_600_000 - pause / 60) * 100) / 100;

// What a visit costs, or null when that isn't known. A rate fixed by a payment wins over the current one,
// so changing a contractor's rate only affects visits since the last payment.
export function visitCost(v: Pick<VisitRow, "hours" | "paid" | "rate">, currentRate?: number) {
  const rate = v.rate ?? (v.paid ? null : currentRate);
  return v.hours == null || rate == null ? null : Math.round(v.hours * rate * 100) / 100;
}

export type EntryType = "Betaling" | "Bijtelling";

export type LedgerEntry = {
  id: string;
  contractor: string;
  type: EntryType;
  date: string;
  amount: number; // always positive, the type decides whether it is added or deducted
  note: string;
};

export type LedgerLine = {
  date: string;
  change: number | null; // null when the visit has no known cost
  balance: number; // what the contractor is owed after this line
} & ({ visit: VisitRow; entry?: undefined } | { entry: LedgerEntry; visit?: undefined });

// A contractor's account, oldest line first: visits and additions raise what they are owed, payments lower it.
// The balance is negative when more was paid than is owed.
export function ledger(
  contractor: string,
  visits: VisitRow[],
  entries: LedgerEntry[],
  dayOf: (iso: string) => string,
  currentRate?: number,
) {
  const lines: LedgerLine[] = [
    ...visits
      .filter((v) => v.end && v.contractor === contractor)
      // Visits settled before the ledger existed have no payment to set against them
      .map((visit) => ({ date: dayOf(visit.start), change: visit.paid ? 0 : visitCost(visit, currentRate), balance: 0, visit }))
      .sort((a, b) => Date.parse(a.visit.start) - Date.parse(b.visit.start)),
    ...entries
      .filter((e) => e.contractor === contractor)
      .map((entry) => ({ date: entry.date, change: entry.type === "Betaling" ? -entry.amount : entry.amount, balance: 0, entry })),
  ].sort((a, b) => a.date.localeCompare(b.date)); // stable: on the same day visits come before payments

  let balance = 0;
  for (const line of lines) {
    balance = Math.round((balance + (line.change ?? 0)) * 100) / 100;
    line.balance = balance;
  }
  const unpriced = lines.reduce((sum, l) => sum + (l.visit && l.change == null ? (l.visit.hours ?? 0) : 0), 0);
  return { lines, balance, unpriced };
}
