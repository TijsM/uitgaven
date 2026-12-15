import { authorized, unauthorized } from "@/lib/auth";
import { deleteEntry, saveEntry, type NewEntry } from "@/lib/notion";

// Books a payment or an addition in a contractor's ledger, or updates it when an id is given.
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();

  const entry = (await req.json()) as NewEntry;
  if (!entry.contractor?.trim()) return Response.json({ error: "Aannemer is verplicht" }, { status: 400 });
  if (entry.type !== "Betaling" && entry.type !== "Bijtelling") {
    return Response.json({ error: "Ongeldig type" }, { status: 400 });
  }
  if (!Number.isFinite(entry.amount) || entry.amount <= 0) {
    return Response.json({ error: "Ongeldig bedrag" }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || Number.isNaN(Date.parse(entry.date))) {
    return Response.json({ error: "Ongeldige datum" }, { status: 400 });
  }

  await saveEntry({ ...entry, amount: Math.round(entry.amount * 100) / 100 });
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Geen id" }, { status: 400 });

  await deleteEntry(id);
  return Response.json({ ok: true });
}
