// Worked hours of a site visit, shared by the form (live preview) and the server (what lands in Notion).
export const visitHours = (start: string, end: string, pause: number) =>
  Math.round(((Date.parse(end) - Date.parse(start)) / 3_600_000 - pause / 60) * 100) / 100;
