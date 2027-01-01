# Etisk Mat

En avansert matlagings-app som gjør det enklere å lage sunn, god og etisk mat.

Dette repoet er **grunnmuren** for en norsk, kildebelagt oppskriftsplattform drevet av
KI-agenter. Plattformen skal samle matoppskrifter, standardisere dem til norsk bokmål og
norske enheter, bygge en ingrediensdatabase, og etter hvert beregne forklarbare skårer for
helse, miljø, dyrevelferd, etikk og pris. Smak skåres ikke – den dekkes av
fremtidige brukervurderinger (ADR 0036).

> **Status:** Under utvikling. Nettstedet er stengt bak innlogging, og bare et lite utvalg
> oppskrifter er publisert. Skårer beregnes fra kildebelagte data med versjonerte formler, men er
> foreløpige; eksempeldata merkes `isExampleData`. Se [`docs/scoring/principles.md`](docs/scoring/principles.md).

## Hva prosjektet er

- Kildebelagt: ingenting publiseres uten dokumentert kilde (provenance).
- Standardisert: norsk bokmål, og visningsenheter `g`, `ml`, `ts`, `ss`.
- Forklarbart: alle skårer er versjonerte, bærer confidence og har en forklaring.
- Agent-drevet: data produseres av agenter og **valideres mot schema før lagring**.

## Struktur

Monorepo med pnpm workspace:

| Sti | Innhold |
| --- | --- |
| `apps/web` | Next.js (App Router) – brukerflate |
| `apps/worker` | Fil-pipelinen for oppskriftsimport + agent-workflows (ADR 0050/0053); Inngest ikke koblet til |
| `packages/domain` | Zod-domenemodeller (kilde til sannhet for datakontrakter) |
| `packages/example-data` | Eksempeloppskrifter/-ingredienser (delt av web-appen og dev-seeden) |
| `packages/matvaretabellen` | Kontrollert Matvaretabellen-testimport (snapshot-fixture + mapping) |
| `packages/density` | Tetthetsdata (FAO) for volum→masse-omregning |
| `packages/impact` | Miljøpåvirkningsdata (Agribalyse o.l.) for miljøskår |
| `packages/public-data` | Offentlige datakilder (Kassalapp, SSB, Helsedir) |
| `packages/recipe-crawler` | Oppskrifts-crawler (kun godkjente kilder, ADR 0051) |
| `packages/sources` | Kilderegisteret (SourceRecord-data + vurderinger), ADR 0055 |
| `packages/scoring` | Versjonerte skåringsfunksjoner |
| `packages/validation` | Validering av data mot domeneskjemaer før lagring |
| `packages/repository` | Lagringsuavhengig repository-lag (validerer før lagring) |
| `packages/prompts` | Versjonerte agent-prompter (bygger kun tekst, ingen API-kall) |
| `packages/agents` | Frakoblet agent-kjøringslag: ModelClient-port + runAgent |
| `packages/agent-api` | Agent-API (ADR 0177): lukket handlingsliste, agentkø med leie, `POST /api/agent` og CLI `pnpm kall` |
| `packages/mcp` | MCP-protokollen, felles for agent-API-et og brukernes egne KI-agenter |
| `packages/menu-engine` | Setter sammen menyforslag etter krav og ønsker (ikke i bruk i appen ennå) |
| `packages/ui` | Delte presentasjonskomponenter |
| `packages/adr` | `pnpm adr:ny` for nye ADR-er med konfliktfri ID + CI-sjekk av beslutningsloggen (ADR 20261211-x4av) |
| `data/pipeline` | Fil-basert kandidatkø for oppskriftsimporten (ADR 0053) |
| `docs/` | Visjon, arkitektur, kildepolicy, skåringsprinsipper og ADR-er |

## Kom i gang

Krever Node 22 og pnpm.

```bash
pnpm install
pnpm dev        # kjører web-appen (apps/web)
pnpm lint       # ESLint for hele repoet
pnpm typecheck  # tsc --noEmit per pakke
pnpm test       # Vitest
pnpm kontroll   # samme kontrollutvalg som CI velger for endringene dine (ADR 20261212-d125)
```

## Instrukser for agenter

Felles, varige instrukser for alle KI-agenter ligger i [`AGENTS.md`](AGENTS.md) (Claude Code leser
den via `CLAUDE.md`). Rollefilene for de to Claude-prosjektene ligger i
[`docs/prosjekter/`](docs/prosjekter/). Veikart og neste steg: [`TODO.md`](TODO.md).
