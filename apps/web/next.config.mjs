import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Monorepo: forankre fil-tracing i repo-roten, og bunt med den fil-baserte pipeline-køen
  // (data/pipeline/) inn i serverless-funksjonene, slik at de dynamiske oppskrifts-rutene kan lese
  // de publiserte oppskriftene i runtime også på Vercel (ADR 0070/0071). Lokalt leses de uansett.
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    "/**": ["./data/pipeline/recipes/**", "./data/pipeline/ingredients/**"],
  },
  // Interne pakker eksporteres som TypeScript-kilde og kompileres av Next.
  transpilePackages: [
    "@etisk-mat/domain",
    "@etisk-mat/example-data",
    "@etisk-mat/impact",
    "@etisk-mat/matvaretabellen",
    "@etisk-mat/repository",
    "@etisk-mat/scoring",
    "@etisk-mat/sources",
    "@etisk-mat/ui",
    "@etisk-mat/validation",
  ],
};

export default nextConfig;
