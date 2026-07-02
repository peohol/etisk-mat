import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Entitetsbilder (ADR 0150) serveres fra Supabase Storage (offentlig bucket). `next/image`
  // optimaliserer (nedskalering + WebP) kun for eksplisitt tillatte verter – vi låser til
  // Storage-stien for offentlige objekter på *.supabase.co.
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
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
    "@etisk-mat/density",
    "@etisk-mat/domain",
    "@etisk-mat/example-data",
    "@etisk-mat/impact",
    "@etisk-mat/matvaretabellen",
    "@etisk-mat/public-data",
    "@etisk-mat/repository",
    "@etisk-mat/scoring",
    "@etisk-mat/sources",
    "@etisk-mat/ui",
    "@etisk-mat/validation",
  ],
};

export default nextConfig;
