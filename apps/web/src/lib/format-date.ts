// Visningsformatering av datoer (ISO inn, norsk ut).

/** dd.mm.åååå. Tom tekst for en ugyldig dato. */
export function fmtDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

const MONTH = new Intl.DateTimeFormat("nb-NO", { month: "long", year: "numeric", timeZone: "UTC" });

/** «november 2026» fra en SSB-måned («2026M11»). */
export function fmtSsbMonth(month: string): string {
  return MONTH.format(new Date(`${month.replace("M", "-")}-01T00:00:00Z`));
}

/** Den eldste av to datoer (ISO), der begge kan mangle. */
export function earliestIsoDate(a: string | undefined, b: string | undefined): string | undefined {
  if (a === undefined || b === undefined) return a ?? b;
  return Date.parse(b) < Date.parse(a) ? b : a;
}
