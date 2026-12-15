import { authorized, unauthorized } from "@/lib/auth";
import { saveRate } from "@/lib/notion";

// Sets a contractor's hourly rate, or clears it when rate is null.
export async function PUT(req: Request) {
  if (!authorized(req)) return unauthorized();

  const { contractor, rate } = (await req.json()) as { contractor?: string; rate?: number | null };
  if (!contractor?.trim()) return Response.json({ error: "Aannemer is verplicht" }, { status: 400 });
  if (rate != null && !(Number.isFinite(rate) && rate >= 0)) {
    return Response.json({ error: "Ongeldig uurtarief" }, { status: 400 });
  }

  await saveRate(contractor, rate ?? null);
  return Response.json({ ok: true });
}
