import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * Verten `next/image` får lov å hente entitetsbilder fra. Vi snevrer inn til NØYAKTIG dette
 * prosjektets Supabase-vert når URL-en er kjent i byggemiljøet (så optimalisereren ikke kan brukes
 * som en bilde-proxy mot vilkårlige *.supabase.co-prosjekter), med `*.supabase.co` som trygt
 * fallback lokalt/uten env. Stien er uansett låst til offentlige Storage-objekter under.
 */
function supabaseImageHostname() {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    return url ? new URL(url).hostname : "*.supabase.co";
  } catch {
    return "*.supabase.co";
  }
}

/* Typografiverkstedet viser appens egne sider i rammer. Produksjonen kan fortsatt aldri vises i en ramme. */
const framedBySelf = process.env.VERCEL_ENV !== "production";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Ikke røp rammeverk/versjon i responsen (`X-Powered-By: Next.js`).
  poweredByHeader: false,
  // Entitetsbilder (ADR 0150) serveres fra Supabase Storage (offentlig bucket). `next/image`
  // optimaliserer (nedskalering + WebP) kun for eksplisitt tillatte verter – vi låser til
  // Storage-stien for offentlige objekter på prosjektets Supabase-vert.
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseImageHostname(),
        pathname: "/storage/v1/object/public/**",
      },
    ],
  },
  experimental: {
    serverActions: {
      // Bildeopplasting (ADR 0150): klienten nedskalerer til maks 1536×1024 JPEG (typisk < 1 MB),
      // men grensen settes romslig så også store kamerabilder går gjennom før ev. klient-feil.
      bodySizeLimit: "8mb",
    },
  },
  // MERK: `optimizePackageImports: ["@etisk-mat/ui"]` er bevisst FJERNET. Optimalisereren cacher en
  // navn→modul-tabell for barrelen i `.next/cache`. Når en eksport flyttes mellom moduler (f.eks.
  // `Sheet` fra `./design` til `./Sheet`), oppdaterer ikke den persisterte cachen seg på Vercel
  // (som beholder `.next/cache` mellom bygg), så importen rives om til en modul der eksporten ikke
  // lenger finnes → `undefined` → React-feil #130 i runtime. Korrekt barrel-oppslag (vanlig ESM
  // re-eksport) er rimelig nok for vår lille håndskrevne barrel; vi tar ikke den risikoen igjen.
  // Monorepo: forankre fil-tracing i repo-roten, og bunt med den fil-baserte pipeline-køen
  // (data/pipeline/) inn i serverless-funksjonene, slik at de dynamiske ADMIN-sidene kan lese køen
  // (kandidater/innboks) i runtime også på Vercel. Glob-ene løses fra prosjekt-roten (apps/web), så
  // køen i repo-roten må adresseres relativt (../../) – ikke ./data (Codex P2, PR #166). De PUBLISERTE
  // oppskriftene leses LIVE fra Supabase (ADR 0141–0143); den traced køen brukes også som degraderings-
  // fallback for oppskrifter (`pipeline-corpus.ts`) når Supabase er nede – ikke noe eget oppskrifts-bundle.
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    "/**": ["../../data/pipeline/**"],
  },
  // Sikkerhets-responsheadere på ALLE ruter. Bevisst konservativt valgt så de ikke bryter appen:
  // vi setter IKKE en script-src/style-src-CSP (Next.js' hydrerings-skript og appens mange inline-
  // stiler ville da krevd nonce-oppsett først). CSP-en her begrenser bare direktiver UTEN den
  // risikoen – base-uri, object-src, frame-ancestors og form-action – som gir reell beskyttelse
  // (base-tag-injeksjon, plugin-innhold, clickjacking, skjema-kapring) uten å påvirke skript/stiler/
  // bilder. En full script-CSP med nonce er et eget, UI-testet steg (se TODO.md).
  async headers() {
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: framedBySelf ? "SAMEORIGIN" : "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      },
      // HSTS: Vercel serverer alltid HTTPS; tving nettleseren til det i to år. includeSubDomains er
      // trygt her (appen bor på ett dedikert domene). Ingen `preload` – det er en varig forpliktelse.
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      {
        key: "Content-Security-Policy",
        value: `base-uri 'self'; object-src 'none'; frame-ancestors ${framedBySelf ? "'self'" : "'none'"}; form-action 'self'`,
      },
    ];
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // Gamle engelske stier omdirigeres til de nye norske, så lagrede lenker/bokmerker fortsatt virker.
  // Midlertidige (307) mens appen er under aktiv endring – kan gjøres permanente senere.
  async redirects() {
    return [
      { source: "/recipes", destination: "/oppskrifter", permanent: false },
      { source: "/recipes/:path*", destination: "/oppskrifter/:path*", permanent: false },
      { source: "/ingredients", destination: "/ingredienser", permanent: false },
      { source: "/ingredients/:path*", destination: "/ingredienser/:path*", permanent: false },
      // «Metode og kilder» er delt i to sider; gamle lenker peker til metodesiden.
      { source: "/methodology", destination: "/metode", permanent: false },
      { source: "/metode-og-kilder", destination: "/metode", permanent: false },
    ];
  },
  // Interne pakker eksporteres som TypeScript-kilde og kompileres av Next.
  transpilePackages: [
    "@etisk-mat/agent-api",
    "@etisk-mat/density",
    "@etisk-mat/domain",
    "@etisk-mat/example-data",
    "@etisk-mat/impact",
    "@etisk-mat/matvaretabellen",
    "@etisk-mat/mcp",
    "@etisk-mat/prompts",
    "@etisk-mat/public-data",
    "@etisk-mat/recipe-crawler",
    "@etisk-mat/repository",
    "@etisk-mat/scoring",
    "@etisk-mat/sources",
    "@etisk-mat/ui",
    "@etisk-mat/validation",
  ],
};

export default nextConfig;
