# ADR 0147 – Agent-kjøring som fyller ingrediens-hull fra hint-køen

- Status: akseptert
- Dato: 2026-07-01
- Kontekst-ADR-er: 0051 (crawling-policy), 0053/0140 (Routine-håndtrykk for frakoblede
  forslags-workflows), 0101 (deterministisk kryssjekk), 0113 (`enter_data`-apply), 0135/0138
  (kildedyr-klassifisering), samt «fyll hull»-flyten (Fase 5-redesign, PR #437).

## Kontekst

«Fyll hull»-flyten (Fase 5) er bygd: systemet KJENNER deterministisk hvilke dimensjoner
(næring/miljø/dyrevelferd/pris) som mangler data for en ingrediens
(`apps/web/src/data/ingredient-gaps.ts`), og admin kan knytte en **kommentar** og/eller en
**kilde-lenke** til et bestemt hull på ingredienssiden. Hintet lagres i tabellen
`ingredient_gap_hints` (domene `IngredientGapHint`, status `submitted`/`dismissed`). Et hint er
en **instruks/pekepinn til agenten**, ikke en kildebelagt påstand.

Det som gjensto (PR #437, «Gjenstår bevisst»): selve **agent-kjøringen** som konsumerer
hint-køen og henter det manglende tallet. Denne ADR-en fastsetter hvordan.

## Ikke-forhandlelige rammer

- **Prinsipp 9 (deterministiske tall):** selve tallet (næringsverdi, kg CO₂e, kr/kg,
  velferds-skår) hentes ALLTID fra deterministisk kode mot en **godkjent kilde/snapshot** –
  Matvaretabellen (næring), Poore & Nemecek (miljø), Kassalapp (pris), den dyrespesifikke
  dyrevelferd-rubrikken (velferd). LLM produserer ALDRI et faktatall.
- **Prinsipp 2 + ADR 0051 (ingen fri crawling):** agenten henter kun fra domener godkjent i
  kilderegisteret.

## Beslutning

### 1. LLM tolker kun tekst; tallet er deterministisk

Agenten får hintet (ingrediens + dimensjon + admins kommentar/URL) og gjør ÉN tekst-tolkning:
den velger **oppslagsnøkkelen** (`lookupKey`) den deterministiske innhentingen skal bruke mot
dimensjonens godkjente kilde – f.eks. det norske søkenavnet i Matvaretabellen/Kassalapp, P&N-
produktet for miljø, eller kildedyret for velferd. Dette speiler `WelfareSourceSuggestion`
(ADR 0138): modellen velger bare hvilken rubrikk/kilde-oppslag som gjelder, aldri tallet.

Klarer agenten ikke å utlede en trygg oppslagsnøkkel fra hintet, setter den `lookupKey = null`
(«usikker»): ingenting hentes, og hullet forblir til admin (som ved `sourceAnimal = null` i
ADR 0135/0138). Forslaget er en **modell-vurdering** og kan aldri ha status `published`.

Det deterministiske laget (workflow/CLI, egen slice) kjører så de eksisterende, kildebelagte
innhentings-funksjonene (`runNutritionAcquire`/`runEnvironmentAcquire`/`runPriceAcquire`/
`runWelfareAcquire`) med agentens `lookupKey` og får tilbake tallet + kilden.

### 2. Admins kilde-lenke er et hint, aldri en crawle-kilde

Admins `sourceUrl` i et hint kan peke på et domene som IKKE er i kilderegisteret. Agenten
**crawler den aldri** (ADR 0051). URL-en brukes kun som tolknings-pekepinn (hvilken vare/hvilket
kildedyr admin mener). Peker den på et ikke-godkjent domene, logges den som **kandidat til
kilde-review** – den blir aldri en faktakilde uten en egen kilderegister-beslutning.

### 3. Omfang denne omgangen: forslag → review (ikke auto-fyll)

Agent-kjøringen stopper ved et **sporbart forslag** som admin godkjenner i review før det teller
i skåringen – samme trygge, additive mønster som substitusjons- (ADR 0124) og kildedyr-sporet
(ADR 0138). Selve innfletting i skåringen skjer via `enter_data`-laget (ADR 0113), koblet på som
en egen, senere PR. Dette gjør hver slice liten og reversibel, og hindrer at feilhentet data
teller før admin har sett det.

> Merk: disse tre valgene (særlig 2 og 3) ble tatt uten interaktiv avklaring fra repo-eier fordi
> avklarings-verktøyet var utilgjengelig i økten. De følger de ikke-forhandlelige prinsippene og
> det etablerte frakoblede mønsteret, men repo-eier kan styre dem om i review av denne ADR-en.

## Konsekvenser

- Ny domene-primitiv `GapFillSuggestion` (agent-forslaget: `ingredientId` + `dimension` +
  `lookupKey | null` + `rationale` + `confidence`), bundet til hullet vi spurte om via
  `gapFillSuggestionSchemaFor(ingredientId, dimension)` – et forslag for feil ingrediens/dimensjon
  avvises deterministisk (som `welfareSourceSuggestionSchemaFor`).
- Senere slices: versjonert prompt `gap-fill-source-selection`, frakoblet workflow `suggestGapFill`
  (ny run-type `gap_fill_suggestion`), Routine-håndtrykk (`pnpm agent gap-fill start/submit/list`)
  som leser hint-køen og kjører den deterministiske innhentingen, og admin-review-UI som gjør et
  godkjent forslag om til et kildebelagt `enter_data`-bevis (ADR 0113).
- Velferds-dimensjonen kan gjenbruke det eksisterende kildedyr-sporet (ADR 0138): der er
  «lookupKey» kildedyret. Domene-primitiven holder seg dimensjons-agnostisk; workflow-laget ruter
  per dimensjon.
