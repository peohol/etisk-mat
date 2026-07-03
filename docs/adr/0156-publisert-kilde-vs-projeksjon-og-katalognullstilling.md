# ADR 0156: «Publisert» = fil-kø-kilde vs. Supabase-projeksjon, og hvorfor katalog-nullstilling er en engangsoperasjon (ikke løpende GC)

- Status: akseptert (2026-07-03)
- Relatert: ADR 0133 (dev-seed av publisert korpus), ADR 0141–0143 (web leser oppskrifter live fra
  Supabase), produksjonsklargjøring Fase 2 (`reset:recipe-catalog`,
  `docs/plans/produksjonsklargjoring.md`).

## Kontekst (spørsmålet som utløste denne ADR-en)

Etter Fase 2-nullstillingen viste `/admin/gaps` fortsatt 4 oppskrifter som «Publisert», selv om ingen
var synlige eller søkbare i appen. Spørsmålet fra repo-eier: er dette en feil som krever et system for
automatisk opprydding, eller et resultat av den manuelle nullstillingen som ikke forventes i drift?

## Modellen (hvorfor de to tallene kan gape)

Publiserte oppskrifter har TO representasjoner med hvert sitt ansvar:

1. **Fil-køen (`data/pipeline/`, committet i git) er KILDEN.** `apply-recipe-reviews` setter en
   kandidat til `status: "published"` her. Denne committede korpuset er BEVISST flerbruks: det er
   samtidig (a) seedens kilde, (b) integrasjonstest-fixturene for hele skårings-/datalån-/miljø-stacken
   (`loadFallbackRecipes()`), og (c) det historiske provenanssporet. Det er derfor **permanent** – ikke
   ment å nullstilles.
2. **Supabase `recipes`-tabellen er en PROJEKSJON.** `seed:published-corpus` (ADR 0133) bygger den ved å
   `upsert`-e ALLE fil-kø-publiserte kandidater. Appen leser projeksjonen live per forespørsel
   (ADR 0141–0143).

Leserne fordeler seg slik:

| Flate | Leser fra | Hva den viser |
| --- | --- | --- |
| Offentlig app (forside/oppskrifter/søk) | Supabase `recipes` (live) | **projeksjonen** |
| `/admin/gaps` (kandidat-status) | fil-køen (`loadPipelineAdminData`) | **kilden** |
| Referanse-/fallback-data (dev/CI/test) | committet fil-kø | **kilden** |

I **normal drift** holdes de to i takt: publisér (`apply-recipe-reviews` → fil-kø) → seed → projeksjon.
Ingen spøkelser oppstår.

## Hva som faktisk skjedde

`reset:recipe-catalog` (Fase 2) tømte bare **projeksjonen** (DB). Den rørte ikke **kilden** (den
committede fil-køen), som fortsatt har 19 `published`-kandidater. Derfor:

- DB tom → appen tom ✓ (den rene tavla, som ønsket).
- Fil-køen fortsatt «publisert» → `/admin/gaps` viste spøkelser.
- (Fella: en full re-seed ville gjenopplivd alle 19 i DB.)

De «4» var spesifikt publiserte kandidater som fortsatt hadde ÅPNE review-varsler – de eneste
publiserte som `/admin/gaps` løftet inn i «venter på deg»-lista.

## Beslutning

**Dette er et resultat av den manuelle nullstillingen, ikke en drifts-tilbakevendende feil. Vi bygger
IKKE en løpende opprydnings-/GC-daemon.** Begrunnelse:

- Spøkelset oppstår KUN fra en katalog-nullstilling – en bevisst, sjelden admin-operasjon (v1
  dev=prod). Vanlig publisering skaper aldri divergens.
- Den committede fil-køen er bevisst permanent (test-fixtures + seed-kilde + provenans). Å fysisk
  «rydde» den (flytte/slette publiserte artefakter) er feil lever: det river bort integrasjonstest-
  fixturene (bekreftet – en fysisk arkivering brøt 17 tester i skårings-/datalån-/miljø-stacken).

I stedet, to målrettede, ikke-destruktive grep:

1. **Ærlig admin-flate (implementert her):** `/admin/gaps` surfacer bare en `published`-kandidat i
   «venter på deg» når oppskriften FAKTISK er live i DB (finnes blant de live `views`). Etter en
   nullstilling forsvinner spøkelsene; i normal drift (publisert == live) endres ingenting.
   `needs_review`-kandidater (i køen, ikke live ennå) er upåvirket.
2. **Kuratert live-katalog (repo-eier-beslutning, se under):** for å bygge den LIVE katalogen «på nytt
   med kun kalibrert kvalitet» uten å røre test-korpuset, styres hva som skrives til DB – enten ved å
   IKKE kjøre en full re-seed (publisér kalibrerte oppskrifter deltvis), eller ved en eksplisitt
   live-katalog-allowlist som seeden respekterer. Dette er en produkt-/arkitekturbeslutning som holdes
   åpen til repo-eier velger.

## Konsekvenser

- `/admin/gaps` lyver ikke lenger om publiserte oppskrifter som ikke er live.
- Ingen ny alltid-på-maskineri; kompleksiteten holdes der den hører hjemme (den sjeldne nullstillingen).
- Den committede fil-køen forblir intakt som test-fixtures + provenans.
- Åpent punkt: den durable «kun kalibrert i live-katalogen»-mekanismen (allowlist vs. delvis publisering)
  – se plan-loggen.
