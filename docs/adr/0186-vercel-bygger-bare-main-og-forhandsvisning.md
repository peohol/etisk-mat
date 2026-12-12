# ADR 0186: Vercel bygger bare `main` og grener under `forhandsvisning/`

- **Status:** Vedtatt
- **Dato:** 2026-12-10
- **Kontekst:** Bestilt av repo-eier etter tilsvarende endring i Nanomol (peohol/nanomol #815/#816).

## Kontekst

Vercel bygger appen for hver commit på hver gren. Døgnet 9.12 08:00 – 10.12 08:00 UTC ga om lag
110 bygg: rundt 31 produksjonsutrullinger fra `main` og rundt 77 forhåndsvisninger fra agentenes
arbeidsgrener (`claude/…`, både tråder og Routinen). Ingen arbeidsflyt bruker forhåndsvisningene:
CI (lint, typecheck, test) og den nattlige e2e-kjøringen går i GitHub Actions, og PR-kontrollen ser
på CI. En PR-gren får typisk 3–10 commits (rettelser, Codex-funn, `main` flettet inn), og hver av
dem ga et fullt Next-bygg.

## Beslutning

1. `apps/web/vercel.json` (Vercel-prosjektets rotmappe er `apps/web`) har
   `git.deploymentEnabled`:

   | Gren | Bygges av Vercel |
   | --- | --- |
   | `main` | Ja, til produksjonen |
   | `forhandsvisning/**` | Ja, som forhåndsvisning |
   | Alle andre (`claude/**`, Routinen, Codex, Dependabot …) | Nei, heller ikke med åpen PR |

   Treffer en gren flere mønstre, bygges den når ett av dem er `true` (Vercels regel), så `main`
   og `forhandsvisning/**` vinner over `**: false`.
2. **Trengs en forhåndsvisning** (når endringen bør testes i UI av repo-eier før merge), kan samme
   commit skyves til en gren under `forhandsvisning/` i tillegg til arbeidsgrenen. Grenen slettes
   når PR-en er merget eller lukket.
3. Ingen endring i Vercels prosjektinnstillinger. *(Endret av ADR 20261212-d125: `main` bygges nå
   bare når noe siden siste vellykkede utrulling påvirker appen – kode, `data/pipeline/` eller
   byggoppsett – via `ignoreCommand`. Rene dokumentasjons-, CI- og migrasjonsendringer bygges ikke.)*
4. `apps/web/src/lib/vercel-builds.test.ts` tolker reglene som Vercel og passer på at `main` og
   `forhandsvisning/**` bygges og at andre grener ikke gjør det.

## Konsekvenser

- Forventet om lag 70 % færre bygg på travle dager; produksjonsutrullingene er uendret.
- PR-er får ikke lenger en automatisk Vercel-sjekk eller forhåndsvisningslenke. Ingen påkrevd
  kontroll bruker den (`main` har ingen branch protection, og CI er GitHub Actions).
- Vercel leser `vercel.json` i commiten som skyves. En gren laget fra `main` før denne endringen
  bygges fortsatt til den har flettet inn `main`.

## Slik reverseres det

Fjern `git`-blokken fra `apps/web/vercel.json` (og testen). Da bygger Vercel alle grener igjen.
