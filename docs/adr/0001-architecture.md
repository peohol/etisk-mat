# ADR 0001: Monorepo og teknologivalg

- Status: Akseptert
- Dato: 2026-06-06

## Kontekst

Vi etablerer grunnmuren for en norsk, kildebelagt oppskriftsplattform drevet av KI-agenter.
Vi trenger en struktur som er trygg, ryddig og utvidbar, der datakontrakter er sentrale og
deles på tvers av brukerflate og bakgrunnsprosessering.

## Beslutning

- **Monorepo** med pnpm workspace: `apps/web`, `apps/worker` og pakkene `domain`,
  `scoring`, `validation`, `prompts`, `ui`.
- **`packages/domain`** med Zod er kilde til sannhet for datakontrakter; typer utledes derfra.
- **TypeScript i strict-modus** overalt.
- **Next.js (App Router) + Tailwind** for web.
- **Interne pakker eksporterer TypeScript-kilde** og kompileres av konsumentene
  (`transpilePackages` i Next). Ikke noe eget byggesteg i v1.
- **Planlagt stack:** Supabase/Postgres (backend), Inngest (workflows), Vercel (deploy).
  Disse er ikke koblet til i v1.
- **GitHub Actions** kjører lint, typecheck og test.

## Konsekvenser

- Delte datakontrakter gir konsistens og gjør validering enkel og sentral.
- Uten byggesteg blir oppsettet enkelt, men konsumenter må kunne kompilere TS-kilde
  (løst for web via `transpilePackages`).
- Pakker uten kompilat kan ikke uten videre konsumeres av rene Node-prosesser uten en
  TS-loader; `apps/worker` bruker `tsx` i utvikling. Et byggesteg kan innføres senere via ADR.
- Valg av planlagt stack låser oss ikke før integrasjonene faktisk bygges.

## Alternativer vurdert

- **Polyrepo:** forkastet – vanskeligere å dele datakontrakter tidlig.
- **Byggede pakker (tsc/tsup) fra start:** forkastet i v1 – unødvendig kompleksitet nå.
- **Turborepo/Nx:** ikke nødvendig ennå; kan vurderes når antall pakker/oppgaver vokser.
