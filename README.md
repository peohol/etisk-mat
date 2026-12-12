# Etisk Mat

En avansert matlagings-app som gjør det enklere å lage sunn, god og etisk mat.

Dette repoet er **grunnmuren** for en norsk, kildebelagt oppskriftsplattform drevet av
KI-agenter. Plattformen skal samle matoppskrifter, standardisere dem til norsk bokmål og
norske enheter, bygge en ingrediensdatabase, og etter hvert beregne forklarbare skårer for
helse, miljø, dyrevelferd, etikk og pris. Smak skåres ikke – den dekkes av
fremtidige brukervurderinger (ADR 0036).

> **Status:** Tidlig versjon. Alle skårer er **eksempeldata** og representerer ingen reelle
> vurderinger. Se [`docs/scoring/principles.md`](docs/scoring/principles.md).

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
| `apps/worker` | Agent-workflows + AnthropicModelClient-adapteren (ADR 0050); Inngest ikke koblet til |
| `packages/domain` | Zod-domenemodeller (kilde til sannhet for datakontrakter) |
| `packages/example-data` | Eksempeloppskrifter/-ingredienser (delt av web-appen og dev-seeden) |
| `packages/matvaretabellen` | Kontrollert Matvaretabellen-testimport (snapshot-fixture + mapping) |
| `packages/density` | Tetthetsdata (FAO) for volum→masse-omregning |
| `packages/impact` | Miljøpåvirkningsdata (Agribalyse o.l.) for miljøskår |
| `packages/public-data` | Offentlige datakilder (Kassalapp, SSB, Helsedir) |
| `packages/recipe-crawler` | Oppskrifts-crawler (kun godkjente kilder, ADR 0051) |
| `packages/sources` | Kilderegisteret (SourceRecord-data + vurderinger), ADR 0055 |
| `packages/scoring` | Versjonerte skåringsfunksjoner (placeholder i v1) |
| `packages/validation` | Validering av data mot domeneskjemaer før lagring |
| `packages/repository` | Lagringsuavhengig repository-lag (validerer før lagring) |
| `packages/prompts` | Versjonerte agent-prompter (bygger kun tekst, ingen API-kall) |
| `packages/agents` | Frakoblet agent-kjøringslag: ModelClient-port + runAgent |
| `packages/agent-api` | Agent-API (ADR 0177): lukket handlingsliste, agentkø med leie, `POST /api/agent` og CLI `pnpm kall` |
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

## Hvordan agenter skal arbeide

1. Hent data kun fra **godkjente kilder** (se [`docs/source-policy`](docs/source-policy/initial-source-policy.md)). Ingen fri crawling.
2. Produser output som JSON og ta vare på `SourceMetadata` for alt.
3. **Valider mot riktig domeneskjema før lagring** (`packages/validation`).
4. Sett `confidence` og knytt `EvidenceItem` til kilder.
5. Merk uferdige/eksempeldata tydelig (`isExampleData`).

Permanente instruksjoner for KI-økter ligger i [`CLAUDE.md`](CLAUDE.md).

## Bevisst ikke implementert ennå

- Database/persistens (Supabase/Postgres er planlagt, ikke koblet til).
- Bakgrunnskjøring (Inngest er planlagt; `apps/worker` er kun plassholder).
- Reelle skåringsformler (kun versjonerte placeholdere).
- Datainnhenting/standardisering i praksis (ingen scraping, ingen API-kall).
- Autentisering, søk, bilder og deploy-oppsett.

Se [`TODO.md`](TODO.md) for veikart og neste steg.
