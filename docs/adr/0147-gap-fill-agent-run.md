# ADR 0147 – Agent-kjøring som fyller ingrediens-hull fra hint-køen

- Status: Erstattet av agentkøen (ADR 0177) og ADR 20261226-14sp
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

### 4. Slice 3b – den deterministiske innhentingen kobles på i submit

`gap-fill submit` kjører nå, når agenten har gitt en `lookupKey`, dimensjonens EKSISTERENDE,
kildebelagte innhentings-funksjon i **DRY-RUN** med `lookupKey` som søkenavn, og legger
kandidat-verdien + kilden DETERMINISTISK på forslags-artefaktet (`suggestion.json`, feltet
`acquisition`). Ingenting skrives til skåringen – forslaget går fortsatt kun til review (slice 4).

Kandidat-formen er ÆRLIG per dimensjon (varierer med hva innhentingen faktisk gir):

- **næring** → `runNutritionAcquire({ foods, name: lookupKey, dryRun })`: et kilde-MATCH
  (matchet `foodId`/`foodName`/`ingredientId`/kategori). Selve næringstallene materialiseres
  deterministisk først ved godkjenning (slice 4), ikke her.
- **miljø** → `runEnvironmentAcquire({ ingredientId, name: lookupKey, category, dryRun })`: en
  P&N-produkt-mapping (kilde-match). kg CO₂e hentes deterministisk ved godkjenning.
- **pris** → `runPriceAcquire({ ingredientId, name: lookupKey, densityGramPerMl?, gramPerPiece?,
  dryRun })`: et kr/kg-TALL direkte. Masse-fakta (tetthet / gram-per-stykk) hentes deterministisk fra
  korpuset (samme kilde som acquire-gaps) og sendes med, så volum-/stykkvarer (melk/fløte i ml, egg i
  stk) også lar seg regne om. Best-effort (ADR 0089/0090): uten nøkkel returneres `no_token` uten
  nettverkskall, og enhver feil degraderer pent uten å blokkere forslaget.
- **velferd** → INGEN egen innhenting her: peker til det eksisterende kildedyr-sporet
  (`agent welfare-source`, ADR 0138), der «lookupKey» er kildedyret og velferds-skåren bygges
  deterministisk fra rubrikken. Ikke duplisert.

**ADR 0101 (kryssjekk av avlest tall) er ikke relevant i dette sporet:** agenten leser aldri av
et tall fra kildetekst – den velger kun oppslagsnøkkelen, og tallet kommer fra deterministisk kode
mot kilden. Kryssjekk-laget gjelder mengde-parsing (ADR 0052 steg 5–6), ikke gap-fill.

Alle nettverks-/katalog-/token-avhengige kall er injiserbare via `AgentCliIo` (foods-katalog,
fixtures-kataloger, Kassalapp-token/fetch/base), så CLI-testene kjører uten nett/Supabase.

### 5. Slice 4 – godkjenning materialiserer deterministisk (worker først, så web)

Etter avklaring med repo-eier deles slice 4 i to: **4a (worker-materialisering)** og **4b
(admin-web-UI)**, koblet sammen (full flyt).

**4a – `gap-fill approve --ingredient <id> --dimension <dim>`:** leser forslags-artefaktet fra
submit (validert bundet til hullet via `gapFillSuggestionSchemaFor`) og kjører SAMME deterministiske
innhenting som submit, men på **EKTE** (`dryRun = false`), med agentens `lookupKey`. Det skriver den
kildebelagte raden til dimensjonens fixture (nærings-/miljø-/pris-innhentingens egne snapshots), så
dataen faktisk **teller i skåringen** (prinsipp 9: tallet fra kode mot en godkjent kilde, aldri
modellen). Deretter **lukkes hintet** i køen (`ingredient_gap_hints`).

Sentrale valg:
- **Materialisering = kjør den ekte innhentingen, ikke et syntetisk `enter_data`-tall.** For
  nutrition/miljø er kandidaten et kilde-MATCH (ikke et skalartall), så den ærlige materialiseringen
  er å kjøre dimensjonens egen innhenting (samme som `acquire-gaps`), ikke å presse et tall inn i
  `enter_data`. `enter_data` (ADR 0113) passer rent kun for skalar-dimensjoner (pris); den generelle
  veien her er dimensjonens versjonerte bevislag. Dette holder provenansen ærlig per dimensjon.
- **Hintet lukkes bare når materialiseringen faktisk lyktes** (`acquired`/`already_present`). Feiler
  den (mangler nøkkel/treff), lukkes hintet ALDRI – forslaget forblir til ny vurdering.
- **Nærings-vakt:** `runNutritionAcquire` avleder ingrediens-id fra den MATCHEDE matvaren (mens
  miljø/pris nøkler på hullets `ingredientId`). Approve forhåndssjekker derfor med en dry-run og
  materialiserer/lukker KUN når den avledede id-en er nettopp hullets ingrediens – ellers skrives intet
  urelatert korpus-innslag, og hintet står. En eksisterende ingrediens får næring via kanonisering/
  datalån (ADR 0130), ikke ved å skrive et nytt korpus-innslag.
- **Velferd materialiseres ikke her:** approve ruter til kildedyr-sporet (`agent welfare-source`,
  ADR 0138) og lar hintet stå (det lukkes når velferd faktisk innhentes der).
- Hint-lukkingen er injiserbar (`closeGapHint`, default: slett raden), så CLI-en testes uten Supabase.
  Datadetektoren er datadrevet: når dataen er materialisert forsvinner hullet uansett – lukkingen
  fjerner bare den nå-utdaterte «sendt til agentene»-markøren.

**4b – admin-web-UI:** en `/admin`-side (mønster fra `/admin/substitutions`) synker
forslags-artefaktene og lar admin godkjenne/avvise; godkjenning trigger 4a-materialiseringen. UI-nær,
testes i UI av repo-eier før merge.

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
