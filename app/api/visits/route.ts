import { authorized, unauthorized } from "@/lib/auth";
import { deleteVisit, listVisits, markVisits, saveVisit, type Visit } from "@/lib/notion";
import { visitHours } from "@/lib/visits";

export async function GET(req: Request) {
  if (!authorized(req)) return unauthorized();
  return Response.json(await listVisits());
}

// Creates a visit, or updates it when an id is given.
export async function POST(req: Request) {
  if (!authorized(req)) return unauthorized();

  const visit = (await req.json()) as Visit;
  if (!visit.contractor?.trim()) return Response.json({ error: "Aannemer is verplicht" }, { status: 400 });
  if (Number.isNaN(Date.parse(visit.start))) return Response.json({ error: "Ongeldige starttijd" }, { status: 400 });
  if (visit.end && !(visitHours(visit.start, visit.end, visit.pause ?? 0) > 0)) {
    return Response.json({ error: "Einde moet na de start liggen" }, { status: 400 });
  }

  await saveVisit(visit);
  return Response.json({ ok: true });
}

// Marks visits as paid or unpaid.
export async function PATCH(req: Request) {
  if (!authorized(req)) return unauthorized();

  const { ids, paid } = (await req.json()) as { ids?: string[]; paid?: boolean };
  if (!Array.isArray(ids) || !ids.length || typeof paid !== "boolean") {
    return Response.json({ error: "Ongeldige aanvraag" }, { status: 400 });
  }

  await markVisits(ids, paid);
  return Response.json({ ok: true });
}

export async function DELETE(req: Request) {
  if (!authorized(req)) return unauthorized();

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return Response.json({ error: "Geen id" }, { status: 400 });

  await deleteVisit(id);
  return Response.json({ ok: true });
}
