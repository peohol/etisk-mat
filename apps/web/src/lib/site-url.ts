// Kanonisk grunn-URL for absolutte lenker (SEO-metadata i layout.tsx, robots.txt, sitemap.xml).
//
// Prioritet:
//   1. `SITE_URL` – eksplisitt overstyring. Sett denne i produksjon til ønsket kanonisk domene
//      (f.eks. `https://www.etiskmat.no`) når prosjektet har et eget domene, slik at metadata/sitemap
//      alltid peker på nøyaktig det domenet – uavhengig av hvilket domene Vercel ellers ville valgt.
//   2. `VERCEL_PROJECT_PRODUCTION_URL` – Vercels produksjonsdomene (custom eller *.vercel.app), satt
//      automatisk i alle Vercel-deploys.
//   3. `VERCEL_URL` – domenet til den konkrete deployen (preview-bygg).
//   4. `http://localhost:3000` – lokal utvikling uten Vercel.
export function resolveSiteUrl(): string {
  const explicit = process.env.SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.VERCEL_URL;
  return vercelHost ? `https://${vercelHost}` : "http://localhost:3000";
}
