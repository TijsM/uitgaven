// Worked hours of a site visit, shared by the form (live preview) and the server (what lands in Notion).
export const visitHours = (start: string, end: string, pause: number) =>
  Math.round(((Date.parse(end) - Date.parse(start)) / 3_600_000 - pause / 60) * 100) / 100;

// What a visit costs, or null when that isn't known. Paid visits keep the rate they were paid at,
// so changing a contractor's rate only affects the hours that are still open.
export function visitCost(v: { hours: number | null; paid: boolean; rate: number | null }, currentRate?: number) {
  const rate = v.paid ? v.rate : currentRate;
  return v.hours == null || rate == null ? null : Math.round(v.hours * rate * 100) / 100;
}
