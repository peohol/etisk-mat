# Arbeidsdokument: produksjonsklargjøring, agent-kalibrering og testbatteri

> **Status:** Levende arbeids- og loggdokument. Opprettet 2026-07-02 etter at appen ble satt i drift på
> `www.etiskmat.no`. Formålet er å ta appen fra «i drift med eksempeldata» til «produksjonsklar»: fjerne
> alt test-/beta-preg, kalibrere agent-pipelinen (særlig utstyr og ingrediens-identifisering) til
> pålitelige resultater med minst mulig manuelt etterarbeid, koble agentene på hendelser, og til slutt
> bevise robusthet med et kontrollert crawl – alt dekket av et testbatteri som sjekker appen fra både
> bruker- og admin-perspektiv.
>
> **Slik brukes dokumentet:** Hver fase har `Mål`, `Konkrete oppgaver` (med filreferanser), `Akseptanse-
> kriterier`, `Avhengigheter` og en `Status`-boks. Kryss av og loggfør underveis i `## Logg` nederst.
> Oppdater status ved hver merge. Kanonisk visjon ligger fortsatt i
> `docs/architecture/pipeline-admin-vision.md`; dette dokumentet er gjennomførings- og testplanen for
> siste etappe mot produksjon.

---

## Utgangspunkt (kartlagt 2026-07-02)

Kort, kodeforankret nåtilstand som planen bygger på:

- **Produksjon leser live fra Supabase**, og kjører foreløpig mot **samme prosjekt som dev
  (`etisk-mat-dev`)**. Publiserte oppskrifter hentes per forespørsel
  (`apps/web/src/lib/supabase/published-recipes-live.ts`, ADR 0141–0144). Konsekvens: enhver endring av
  data i dev-prosjektet slår umiddelbart ut på live-siden.
- **Ingrediens-beskrivelsene** som vises offentlig bygges av en hardkodet mal med ordet «testimport»
  (`packages/matvaretabellen/src/mapFood.ts:780-782`) + en `rationale`-hale som for auto-hentede
  ingredienser sier «… mapping bør reviewes» (data i
  `packages/matvaretabellen/src/fixtures/acquired-selection.json`). Teksten er allerede skrevet inn i
  `ingredients.description` i databasen, så opprydding krever **både** kodeendring og datamigrasjon/re-import.
- **Hele appen ligger bak en «under utvikling»-port** (`apps/web/src/components/StartGate.tsx`, montert i
  `apps/web/src/app/layout.tsx`), i tillegg til spredte «eksempeldata»/«tidlig versjon»-tekster.
- **Skårene (helse/miljø/dyrevelferd/etikk) er fortsatt eksempeldata** per plattformens ufravikelige
  prinsipp (`CLAUDE.md`: «Alle skårer i v1 er eksempeldata og skal merkes tydelig»). Dette skiller seg
  fra ingrediensenes **faktatall** (næring fra Matvaretabellen, pris fra Kassalapp), som er kildebelagte
  og reelle. Se beslutning B1.
- **Agent-pipelinen** er en 10+-stegs versjonert løype (`apps/worker/src/pipeline/steps.ts`), kjørt via
  Claude Code Routines med fil-håndtrykk (ADR 0053). To svake ledd bekreftet:
  - **Utstyr** har intet eget lag: ingen agent, intet `Equipment`-domeneskjema, ingen kanonisering – kun
    frie strenger unionert fra stegene (`deriveRecipeEquipment`, `steps.ts:1477`) og én *ikke-blokkerende*
    advarsel (`detectEquipmentReviewIssues`, `packages/domain/src/reviewIssueDetection.ts:168`).
  - **Ingrediens-matching** (`packages/matvaretabellen/src/matchFood.ts`) er substring/prefiks-basert uten
    token- eller synonymhåndtering, og bommer på norske variantnavn («koriander malt» → «Korianderfrø»,
    «kajennepepper» → cayenne, «laurbærblad» → «Laurbærblad, tørket»). Dokumentert som funn #2 i
    `docs/reports/fase-a-oppskrifts-pipeline-2026-07-01.md`.
- **Ingen ekte hendelse-trigger** finnes; agentene kjøres på tidsplan eller manuelt. Inngest-sporet er
  rene plassholdere som kaster feil (`apps/worker/src/workflows/*`).
- **Crawling** er implementert og policy-håndhevet for én kilde (Wikibooks Cookbook,
  `packages/recipe-crawler`), men krever at `en.wikibooks.org` legges i kjøremiljøets egress-allowlist.
- **Testdekning:** ~263 enhetstester + 3 Postgres-integrasjonstester. **Ingen** ende-til-ende-/nettleser-
  tester; ingen test driver selve web-UI-et eller auth-/handleliste-/søk-/admin-flytene.

---

## Beslutninger (repo-eier)

Disse styrer rekkefølge og risiko.

- **B0 – Miljø: AVGJORT 2026-07-02 → «ett miljø (dev=prod)».** Vi beholder ett Supabase-prosjekt for v1.
  Fase 2 (sletting) og kalibreringen (Fase 3/5) skjer på live-databasen; bevisst akseptert risiko fordi
  alt er eksempeldata og trafikken er lav. Konsekvens loggført: gjør slettingen/kalibreringen i en rolig
  periode, og vurder en kort «vi fyller på med oppskrifter»-melding mens katalogen er tynn. (Et eget
  prod-prosjekt kan skilles ut senere når reelle brukerdata begynner å samle seg – da via
  `docs/runbooks/produksjons-deploy.md`.)
- **B1 – Skår-merking: AVGJORT 2026-07-02 → «anse skårene som validerte».** Vi fjerner eksempeldata-/
  test-preget og presenterer skårene som appens reelle, kildeforankrede vurderinger. **Integritets-nyanse
  (bevarer kildeprinsippet):** dette gjelder skårer som faktisk har ekte, kildebelagt underliggende data.
  Enheter som fortsatt mangler ekte data (internt `isExampleData`/placeholder) skal IKKE vises som en
  falsk «validert» skår – de holdes ute av `published` (som i dag) eller vises som «ikke vurdert ennå»
  (en ærlig datakomplett­hets-tilstand, ikke «eksempeldata»-preg). Slik forsvinner test-preget uten at vi
  presenterer uvaliderte tall som fasit. Se Fase 1.
- **B2 – Ambisjonsnivå for hendelse-trigging (Fase 4).** «God nok» i dag = webhook som treffer Routinens
  eksisterende API-trigger (innenfor 1-times-taket). «Ekte» lav-latens krever Inngest-serve-laget +
  betalt modell-tilkobling (ADR 0050). **Anbefaling:** start med webhook→API-trigger; utsett Inngest til
  volum krever det.

---

## Fase 0 – Miljø (AVGJORT: ett miljø)

**Beslutning (B0):** Vi kjører på ett Supabase-prosjekt (dev=prod) for v1. Ingen egen miljøseparasjon nå.

**Konsekvenser som styrer resten:**
- Fase 2 (sletting) og Fase 3/5 (kalibrering/crawl) skjer på live-databasen. Gjør dem i en rolig periode.
- Vurder en kort, vennlig «vi fyller på med nye oppskrifter»-tomtilstand mens katalogen er tynn etter
  slettingen, så siden ikke ser «ødelagt» ut for en tilfeldig besøkende.
- Slette-skriptet (Fase 2) må uansett være guardet og idempotent; «ett miljø» hever ikke terskelen for å
  være forsiktig med selve slettingen.

**Status:** [x] Avgjort 2026-07-02. Ingen ytterligere handling i denne fasen.

---

## Fase 1 – Fjern test-/beta-preg og legg siste hånd på UX

**Mål:** ingen tekst i den offentlige flaten antyder at appen er en test-/utviklingsversjon, ingrediens-
beskrivelsene leser som ferdig produkt, og skårene presenteres som appens reelle vurderinger (B1) – uten
å presentere enheter som mangler ekte data som falske «validerte» skår.

**Konkrete oppgaver:**
1. **Av-monter «under utvikling»-porten** `StartGate` (`apps/web/src/components/StartGate.tsx`,
   `apps/web/src/app/layout.tsx`). Behold komponenten i repoet om ønskelig, men fjern den fra layouten.
2. **Ingrediens-beskrivelsen (kode):** skriv om malen i `packages/matvaretabellen/src/mapFood.ts:780-782`
   så «testimport» og «mapping bør reviewes» forsvinner fra det brukerrettede feltet. Flytt det interne
   utvalgs-`rationale` til et admin-/internt felt, eller dropp det fra `description`. Rør ikke selve
   faktatallene eller kildene.
3. **Ingrediens-beskrivelsen (data):** migrer/re-generer eksisterende `ingredients.description` i Supabase
   (og `acquired-selection.json`) så allerede-importerte rader også blir renset. Krever en liten,
   idempotent datamigrasjon eller re-import – bare kodeendringen er ikke nok.
4. **Fjern/omform «eksempeldata»-tekster** som er rene test-signaler:
   `apps/web/src/components/RecipesList.tsx:544-545` («alt er eksempeldata»),
   `apps/web/src/app/layout.tsx` sidebeskrivelse «(under utvikling)»,
   `apps/web/src/app/about/page.tsx:28,58-61`.
5. **Fjern eksempeldata-preget på skårene** (B1 = validerte): `packages/ui/src/ExplanationPanel.tsx:174-176`
   («Alle tall her er eksempeldata») og `RecipeDetail.tsx:970-974` («Eksempel-stemmer») fjernes/omskrives
   så skårene presenteres som appens reelle, kildeforankrede vurderinger. **Men:** behold
   usikkerhets-/datakomplett­hets-merking som «Foreløpig»/«Ikke vurdert ennå»
   (`packages/ui/src/score-logic.ts`, `ExplanationPanel.tsx:132`) – det er legitim datakvalitet, ikke
   beta-preg, og er nettopp mekanismen som holder enheter uten ekte data fra å vises som falske validerte
   skår. Kontroller at ingen enhet med internt `isExampleData: true` (placeholder) faktisk er `published`
   med en skår som nå fremstår som validert; slike ruter til «ikke vurdert»/review i stedet.
6. **Verifiser publiseringsgaten** holder linja: `published` krever fortsatt kilde + ekte data (ikke
   placeholder). B1 endrer presentasjonen av validerte skår, ikke kravet om at publiserte tall er
   kildebelagte.
7. **UX-finpuss** (samle løse tråder): gå gjennom forside, oppskriftsliste/-side, ingrediensliste/-side og
   metode/kilder for konsistens, tomtilstander og språk. `/metode` og `/kilder` er allerede formulert som
   drift og trenger ikke test-opprydding.

**Akseptansekriterier:** En vanlig besøkende møter ingen port, ingen «testimport», ingen «under
utvikling»/«tidlig versjon», og skårene fremstår som reelle vurderinger. Ingredienssider viser rene,
kildebelagte beskrivelser. Enheter uten ekte data vises ærlig som «ikke vurdert», aldri som falsk validert
skår. Provenance/kilder er urørt.

**Avhengigheter:** Ingen harde. Kan starte umiddelbart (lav risiko, høy synlig verdi).

**Status:** [x] Gjennomført 2026-07-02 (kode + datamigrasjon). Se logg.

---

## Fase 2 – Nullstill oppskrifter (behold alle ingredienser)

**Mål:** en ren tavle for oppskrifter, med hele ingrediens- og Matvaretabellen-korpuset intakt, som
grunnlag for det manuelle kalibreringsløpet.

**Konkrete oppgaver:**
1. **Bygg et trygt, guardet slette-skript** (`reset:dev-corpus` duger IKKE – det `truncate`-r også
   `ingredients` + Matvaretabellen-korpuset, `packages/repository/src/scripts/resetDevCorpus.ts:115`).
   Nytt skript (speiler eksisterende guard-mønster: dry-run som standard, `MIGRATE_ALLOW`/
   `CONFIRM_TARGET`, aldri produksjon, prosjekt-krysssjekk) som sletter KUN oppskrifts-data:
   ```sql
   delete from scores where subject_type = 'recipe';      -- behold subject_type='ingredient'
   delete from entity_images where entity_type = 'recipe'; -- behold 'ingredient'
   delete from recipes;                                    -- cascader recipe_ingredients + recipe_steps
   -- rydd overlegg/pipeline: recipe_admin_state, recipe_visibility_audit, recipe_overrides, recipe_review_decisions,
   --                         recipe_submissions, review_resolutions (+ ev. brukerdata: user_ratings,
   --                         shopping_lists, favoritter som peker på oppskrifts-slug/id)
   ```
   Ingrediensene er trygge: `recipe_ingredients.ingredient_id` peker på `ingredients` uten cascade, så
   sletting av oppskrifter kan aldri fjerne en ingrediens.
2. **Test skriptet** mot ephemeral Postgres (samme mønster som `*.pg.test.ts`): verifiser at oppskrifts-
   tabellene tømmes, at `ingredients` + Matvaretabellen-korpuset + ingrediens-skår står igjen urørt.
3. **Kjør mot valgt miljø** (avhenger av Fase 0). Verifiser via `inspect:dev-corpus` og på nettsiden at
   ingredienslista er intakt og oppskriftslista er tom.

**Akseptansekriterier:** Null oppskrifter, alle ingredienser + faktatall + Matvaretabellen-korpuset
beholdt. Ingen foreldreløse rader. Skriptet er idempotent, guardet og testet.

**Avhengigheter:** B0 avgjort (ett miljø) → slettingen tømmer live-katalogen; gjør den bevisst i en rolig
periode og vurder en «vi fyller på»-tomtilstand (Fase 0).

**Status:** [~] Skript + test + workflow bygd 2026-07-02 (`reset:recipe-catalog`,
`resetRecipeCatalog.pg.test.ts` grønn mot ephemeral Postgres, workflow
`reset-recipe-catalog.yml`). Gjenstår: kjøre workflowen mot live (dry-run → write) etter merge.

---

## Fase 3 – Manuelt testløp + kalibrering av agentene

**Mål:** legge inn én ekte oppskrift manuelt, kjøre den gjennom hele pipelinen, og finkalibrere agent-
instruksene til konsistent gode resultater med minst mulig manuelt etterarbeid. Særlig fokus: **utstyr** og
**robust ingrediens-identifisering/-import**.

**Konkrete oppgaver:**
1. **Legg inn oppskrift manuelt** via admin «Ny oppskrift» (`/admin/recipes/new` →
   `recipe_submissions` → `pnpm pipeline intake-submissions` → `run`, ADR 0110/0116). Kjør gjennom
   ekstraksjon → … → publiseringsgate og loggfør hvert steg + alt manuelt etterarbeid som trengs.
2. **Ingrediens-identifisering (kjent svakhet, høyest prioritet):** utbedre navne-matcheren
   `packages/matvaretabellen/src/matchFood.ts` (funn #2, `docs/reports/fase-a-...md`):
   token-/ordrekkefølge-uavhengig match, «malt/tørket/hakket»-synonymer, bedre æ/ø/å-folding, og ev.
   forslag av kandidat-matvarekoder til review i stedet for å opprette tomme utkast. Fiks også
   cayenne↔pepper-slug-kollisjonen (funn #5) og vurder token-drevet søkenavn i stedet for slug-avledet
   (`acquireGapsCli.ts:119`).
3. **Utstyr (strukturelt tynt – bygg opp laget):** vurder et `Equipment`-domenebegrep + kanonisering
   (union av frie strenger i dag, `deriveRecipeEquipment`, `steps.ts:1477`), og gjør
   utstyrs-review-detektoren (`reviewIssueDetection.ts:168`) sterkere / ev. blokkerende der utstyr brukes
   i steg men ikke er navngitt. Kalibrer `guided-step-generation`-prompten (R1–R12,
   `packages/prompts/src/guidedStepGeneration.ts`) mot beholder-navngiving og mise-en-place-reglene fra
   visjonen (`pipeline-admin-vision.md` pkt. 2–3). Dette er der repo-eier forventer mest arbeid.
4. **Rydd øvrige Fase A-funn** (nå [#610](https://github.com/peohol/etisk-mat/issues/610)): `servings` påkrevd uten kilde (#3),
   stale kanoniserings-prompt (#4), ekstraksjon aksepterer under-spesifiserte maler (#6), og
   blindveien der 100 % uspesifisert-mengde-oppskrift gir tom fill-in-mal.
5. **Iterér:** kjør 2–3 ulike oppskrifter (ulik kompleksitet: enkel, med utstyr/beholdere, med
   sammensatt ingrediens), mål «manuelle inngrep per oppskrift», og juster prompt-versjoner til tallet
   er lavt og stabilt. Versjonér prompt-endringer (`packages/prompts`) og dokumentér i `docs/scoring`/ADR.

**Akseptansekriterier:** En typisk oppskrift går gjennom pipelinen til `published`/`needs_review` med få,
forutsigbare manuelle inngrep. Ingredienser som finnes i Matvaretabellen blir matchet (ikke opprettet som
tomme utkast). Utstyr er konsistent navngitt og forklart i stegene; ubrukt/uforklart utstyr flagges.
Endringer er versjonerte og testdekket.

**Avhengigheter:** Fase 2 (ren tavle). Gjenbruker eksisterende review-/apply-lag.

**Status:** [~] Påbegynt 2026-07-02: oppgave 2 (ingrediens-matcheren, funn #2 + #5) er løst og
testdekket (ADR 0153). Oppgave 3 (utstyrslaget) er bygd og testdekket (ADR 0154): kanonisk
utstyrsvokabular i domenet, toveis deteksjon (`unused_equipment` uten falske positive +
ny blokkerende `missing_equipment`), prompt R13 (`guided-step-generation@0.6.0`). Gjenstår:
øvrige Fase A-funn (oppgave 4) og iterasjonsløpet med ekte oppskrifter (oppgave 1/5).

---

## Fase 4 – Hendelse-triggede agenter

**Mål:** at agentene kan startes av en hendelse (ny oppskrift lagt til prosessering), ikke bare på
tidsplan.

**Konkrete oppgaver (B2 = «god nok i dag»-varianten):**
1. **Hendelseskilde:** en ny rad i `recipe_submissions` med `status='inbox'`
   (`supabase/migrations/20260626130000_recipe_submissions.sql`) er den naturlige triggeren. Fang den via
   en Supabase DB-webhook / Realtime, eller la admin-innsendingen POST-e til et lite Vercel-endepunkt.
2. **Bro til Routinens API-trigger:** hendelsen kaller Routinens eksisterende «kjør nå»-API-trigger
   (`docs/runbooks/routine-oppskriftsimport.md`), som starter én kjøring som gjør `intake-submissions`
   + status-loop akkurat som i dag. **Ingen endring i selve pipelinen kreves.**
3. **Begrensninger loggføres:** Routines har min. 1-times intervall og daglig tak (ADR 0053); dette er
   «reager snart», ikke «reager på sekundet». Ekte lav-latens = Inngest-serve-laget (ubygd) + betalt
   modell (ADR 0050, sovende) – egen, senere beslutning (B2).

**Akseptansekriterier:** Å legge inn en ny oppskrift i admin utløser (innen Routine-taket) en agent-
kjøring uten at noen manuelt starter den. Mekanismen er dokumentert i en runbook.

**Avhengigheter:** Ingen harde mot Fase 1–3, men mest nyttig når pipelinen (Fase 3) er kalibrert.

**Status:** [~] Kodesiden bygd 2026-07-02 (ADR 0155): `triggerPipelineRun` (best-effort varsel av
Routinens API-trigger) kalles fra admin-innsendingen; runbook
`docs/runbooks/hendelse-trigget-agentkjoring.md`. Gjenstår manuelt (repo-eier): opprette
API-triggeren på Routinen + legge `ROUTINE_TRIGGER_URL`(/`_TOKEN`) i Vercel (klikk-for-klikk i
runbooken).

---

## Fase 5 – Kontrollert crawl fra godkjent kilde (produksjons-bevis)

**Mål:** bevise at den kalibrerte pipelinen gir pålitelige nok resultater på et lite, ekte crawl – siste
kvalitetsport før vi anser oppskrifts-innhenting som produksjonsklar.

**Konkrete oppgaver:**
1. **Forutsetning (manuelt, repo-eier):** legg `en.wikibooks.org` i kjøremiljøets/Routinens egress-
   allowlist (ellers 403). Wikibooks Cookbook er den eneste kilden godkjent for `recipe`-crawling
   (`packages/sources/src/index.ts`, ADR 0051/0086/0087).
2. **Kjør et lite crawl:** `pnpm pipeline crawl --limit N` (robots.txt/rate limit/strukturerte fakta er
   allerede håndhevet i `packages/recipe-crawler`), deretter `pnpm pipeline run` gjennom løypa.
3. **Evaluér som i Fase A:** skriv en fersk kvalitetsrapport i `docs/reports/` – andel som når
   `published` uten inngrep, typer manuelle inngrep, gjenstående svakheter. Sammenlign med Fase A for å
   vise at kalibreringen (Fase 3) faktisk hjalp.

**Akseptansekriterier:** Et lite crawl gir en høy andel oppskrifter som publiseres med få inngrep, og
ingen brudd på crawle-policyen. Rapporten konkluderer eksplisitt om innhentingen er produksjonsklar.

**Avhengigheter:** Fase 3 (kalibrering) + manuell egress-allowlisting.

**Status:** [ ] Ikke startet.

---

## Testbatteri – helhetlig sjekk (bruker + admin)

**Mål:** en gjentakbar sjekk av at appen fungerer i sin helhet, fra både vanlig bruker- og admin-
perspektiv. I dag finnes ~263 enhets-/datatester, men **ingen** test som driver web-UI-et eller
auth-/handleliste-/søk-/admin-flytene. Miljøet har Chromium + Playwright forhåndsinstallert, så et
ende-til-ende-lag kan bygges.

**Anbefalt oppbygging:**
- **E2E-lag (nytt):** legg til `@playwright/test` + `playwright.config.ts` (start `next build && next
  start`), og en egen CI-jobb i `.github/workflows/`. Kjør mot et test-Supabase-miljø med seedet korpus.
- **Behold** enhets-/pg-testene som i dag (`pnpm test`, `pnpm test:supabase-import`) – de dekker domene,
  skåring, data-lag og seed godt.

**Brukerperspektiv – scenarier som skal dekkes:**

| ID | Flyt | Forventet |
|----|------|-----------|
| U1 | Åpne forsiden | Laster uten feil, ingen «under utvikling»-port |
| U2 | Bla i `/oppskrifter` | Liste med oppskrifter (live fra DB), miniatyrbilder |
| U3 | Åpne en oppskrift `/oppskrifter/[slug]` | Ingredienser, mengder/enheter, steg, skår-forklaring |
| U4 | Enhetsveksling på en ingredienslinje | g↔ml↔ts↔ss↔stk per tetthet/standardvekt |
| U5 | Veiledet matlaging `/oppskrifter/[slug]/cook` | Steg-for-steg, utstyr/beholdere navngitt |
| U6 | `/ingredienser` + en ingrediensside | Næring, pris, miljø, dyrevelferd – rene beskrivelser (ingen «testimport») |
| U7 | Søk `/sok` + «Hva kan jeg lage?» | Treff på tvers av oppskrifter/ingredienser |
| U8 | Allergenfilter `/allergener` + preferanser | Filtrering slår ut på lister/skår |
| U9 | Registrer bruker + logg inn | Auth-flyt fungerer på prod-domenet |
| U10 | Favoritter + handleliste (innlogget) | Lagres, vises på tvers av økter |

**Adminperspektiv – scenarier som skal dekkes:**

| ID | Flyt | Forventet |
|----|------|-----------|
| A1 | Logg inn som admin, åpne `/admin` | Dashbord «Trenger oppmerksomhet» + telletall |
| A2 | «Ny oppskrift» (fritekst) | Havner i innboks (`recipe_submissions`) med provenance |
| A3 | Løs et review-problem (mengde/utstyr/match/enter_data) | Forhåndsvis effekt → lagre → re-skåring |
| A4 | Rediger publisert oppskrift – innebygd admin-redigering på `/oppskrifter/[slug]` (ADR 0152) | Umiddelbar vs. agent-spor, angre |
| A5 | «Mangler» (`/admin/gaps`) + gap-fyll-modul innebygd på `/ingredienser/[slug]` | Fyll hull, godkjenn i klartekst (ett klikk) |
| A6 | Kildedyr/dyrevelferd – admin-modul innebygd på `/ingredienser/[slug]` (ADR 0152) | Legg inn/endre, skår re-beregnes |
| A7 | Datalån – admin-modul innebygd på `/ingredienser/[slug]` (ADR 0152) | Lån næring, merket som lånt, lukker hint |
| A8 | Bilde: last opp på oppskrift/ingrediens | Beskjæring 3:2, lagres, vises |
| A9 | Publiseringsgate / «Overstyr og publiser likevel» | Blokkere listes, bekreftet overstyring, audit |
| A10 | Ikke-listet e-post mot `/admin` | Avvises (fail-closed) |

**Akseptansekriterier:** Et kjørbart testbatteri (helst i CI) som dekker U1–U10 og A1–A10. Manuell
sjekkliste-variant i mellomtiden (denne tabellen), til e2e-laget er bygd.

**Status:** [~] E2E-laget bygd 2026-07-02: `@playwright/test` + `apps/web/playwright.config.ts`
(bygger/starter appen selv) + spec-ene `e2e/bruker.spec.ts` (U1–U8 + offentlige sider),
`e2e/konto.spec.ts` (U9/U10, gated på `E2E_USER_EMAIL`) og `e2e/admin.spec.ts` (A10
fail-closed + A1 gated på `E2E_ADMIN_EMAIL`). Robust mot tom katalog (ærlige hopp).
Kjørt grønt lokalt mot live-data (14 passerte / 3 ærlige hopp). Ny workflow `e2e.yml`
(manuell + nattlig). Gjenstår: A2–A9 (krever admin-legitimasjon i miljøet) og U4/U5-dybde når
katalogen er fylt igjen (Fase 3/5).

---

## Foreslått rekkefølge

1. **B0-avklaring** (Fase 0) – gate for alt destruktivt.
2. **Fase 1** (fjern test-preg) – kan starte umiddelbart, lav risiko, høy synlig verdi.
3. **Fase 2** (nullstill oppskrifter) – etter Fase 0.
4. **Fase 3** (manuelt løp + kalibrering) – hovedarbeidet; iterer.
5. **Fase 4** (hendelse-trigging) – når pipelinen er kalibrert.
6. **Fase 5** (crawl-bevis) – siste kvalitetsport.
7. **Testbatteri** – bygges parallelt; manuell sjekkliste brukes fra dag én, e2e-lag legges til underveis.

---

## Logg

- **2026-07-02:** Dokument opprettet. Kartlegging av fire områder (test-/provenance-tekster, agent-
  pipeline inkl. utstyr, Routines/event-trigging, sletting + test-infrastruktur) fullført og oppsummert
  over.
- **2026-07-02:** Beslutninger tatt. **B0 = ett miljø (dev=prod)** – kalibrering/sletting skjer på live,
  bevisst risiko. **B1 = anse skårene som validerte** – fjern eksempeldata-preg, men behold ærlig «ikke
  vurdert»-tilstand for enheter uten ekte data (bevarer kildeprinsippet). Fase 0 lukket. Fase 1 er klar
  til å starte og har ingen harde avhengigheter. Neste steg: implementer Fase 1 (fjern StartGate +
  testimport-tekst i kode og DB-data + eksempeldata-preg på skår), i egen PR.
- **2026-07-02 (Fase 1 gjennomført):**
  - `StartGate` av-montert fra `apps/web/src/app/layout.tsx` (komponenten beholdt i repoet), og
    metadata-beskrivelsen mistet «(under utvikling)».
  - Ny brukerrettet beskrivelsesmal i `packages/matvaretabellen/src/mapFood.ts`: «Næringsverdier fra
    Matvaretabellen (matvarekode X: «Y»), oppgitt per 100 g.» – uten «testimport» og uten det interne
    utvalgs-`rationale` (som fortsatt ligger i selection-fixturene for admin/dev).
  - Datamigrasjon `supabase/migrations/20260702160000_clean_ingredient_descriptions.sql`: idempotent
    `regexp_replace` som renser allerede-lagrede `ingredients.description` med den gamle malen.
    Regex + idempotens verifisert mot lokal Postgres 16 (gamle rader transformeres, nye/urelaterte
    røres ikke).
  - «alt er eksempeldata» fjernet fra `RecipesList.tsx`; om-siden omskrevet (drift, ikke «under
    utvikling»/«tidlig versjon», ny «Om skårene»-boks som forklarer kildeprinsippet); «Alle tall her
    er eksempeldata»-foten fjernet fra `ExplanationPanel.tsx`; «Eksempel-stemmer»-seksjonen fjernet
    fra `RecipeDetail.tsx` (live-oppskrifter fikk aldri eksempel-stemmer – `rating: undefined` i
    `recipe-data.ts` – så hele fallback-grenen var død kode på live og er tatt bort).
  - Bevart (B1-integritet): «Ikke vurdert ennå»/«Foreløpig»-tilstandene i `score-logic.ts`/
    `ExplanationPanel.tsx`, publiseringsgaten (`published` krever kilde, aldri `isExampleData`) og
    «(eksempel)»-merket på eksempel-substitusjoner (ærlig datamerking på ikke-publisert innhold).
  - Verifisert: `pnpm lint` + `typecheck` + `test` (2296 grønne) + `next build`. Datamigrasjonen
    kjøres mot DEV via `migrate-supabase-development.yml` når PR-en er merget (logg under).
- **2026-07-02 (Fase 1 datamigrasjon KJØRT og verifisert):** PR #460 merget; workflowen
  `migrate-supabase-development.yml` trigget autonomt (run 28617578700) – 60/60 migrasjoner OK.
  Verifisert over PostgREST: 0 rader igjen med «Kildebasert testimport…», eksisterende rader har den
  nye malen («Næringsverdier fra Matvaretabellen (matvarekode …), oppgitt per 100 g.»). **Fase 1 er
  dermed komplett (kode + data).**
- **2026-07-02 (Fase 3, del 1 – ingrediens-matcheren, ADR 0153):** token-/form-lag i
  `matchFood.ts` (ordrekkefølge-uavhengig kjerne-token-match, hylleform-kompatibilitet
  malt↔tørket↔frø med form-konflikt mot ferskvare, sammensatt-ords-ekvivalens med genitiv-s-fuge,
  alias «kajenne»→«cayenne», hylleform-unntak i bearbeidings-straffen) + slug-disambiguering ved
  variant-kollisjon i `runNutritionAcquire`/`proposeSelection` («Pepper, cayenne, rød» →
  `pepper-cayenne`, funn #5). Alle tre Fase A-bommene (funn #2: «koriander malt», «kajennepepper»,
  «laurbærblad») er nå testdekket og auto-matcher trygt; to likeverdige hylleformer gir fortsatt
  ærlig `ambiguous` → review. 14 nye tester (matchFood/acquireFood/acquireRunner). Codex-review
  adressert (deskriptor-denyliste: «Gulrot, importert, rå» disambigueres ALDRI forbi
  kollisjonsvernet). Merget som PR #461.
- **2026-07-02 (Fase 3, del 2 – utstyrslaget, ADR 0154):** kanonisk utstyrsvokabular i
  `packages/domain/src/equipment.ts` (bøyningstolerant, unicode-ordgrenser, formålshale-stripping:
  «1 stor bolle til gulrøtter» → `bolle`), toveis review-deteksjon i `detectEquipmentReviewIssues`:
  (a) `unused_equipment` flagger ikke lenger R10-impliserte standardredskap (kniv/skjærefjøl/vekt av
  «hakk»/«vei» – de dokumenterte falske positivene fra ekte kjøringer), (b) NY blokkerende
  `missing_equipment` når kjerneutstyr brukes i et trinn men mangler på lista (R8-kompletthet;
  løses med edit_steps/dismiss/requeue gjennom eksisterende apply-lag). Pipelinen mater detektoren
  med tilberedingstrinnene (uten «finn frem»-stegene). Prompt-regel R13 (konsistente utstyrsnavn +
  komplett liste), `guided-step-generation@0.6.0`. Testdekket (equipment.test.ts + oppdaterte
  detektor-/plan-tester). Codex-review adressert: «Rett steg»-skjemaet i admin fikk et valgfritt
  utstyrsliste-felt, så en `missing_equipment`-blocker faktisk kan repareres (equipment-payload til
  apply-laget).
- **2026-07-02 (Fase 2 bygd – guardet oppskrifts-nullstilling):** nytt kirurgisk skript
  `reset:recipe-catalog` (`packages/repository/src/scripts/resetRecipeCatalog.ts`): sletter KUN
  oppskrifts-siden (recipes + cascade recipe_ingredients/recipe_steps, oppskrifts-skårer/-bilder/
  -favoritter, user_ratings (FK-en er bevisst droppet – slettes eksplisitt), admin-/pipeline-
  overleggene, review-resolusjoner + audit; handlelistenes planlagte retter nullstilles men
  avkryssede ingredienser beholdes). Alt i ÉN transaksjon, idempotent, bak samme guard-barriere som
  dev-migreringen + prosjekt-krysssjekk. Integrasjonstestet mot ephemeral Postgres med det EKTE
  skjemaet og det EKTE publiserte korpuset (`resetRecipeCatalog.pg.test.ts`, lagt i
  `test:supabase-import`-suiten): oppskrifts-siden tømmes, ingredienser/bevis/snapshots/
  attributt-provenans/ingrediens-skårer/-bilder/-favoritter står NØYAKTIG som før, andre kjøring er
  no-op. Ny manuell workflow `reset-recipe-catalog.yml` (dry-run som standard, write krever
  dry_run=false + allow_write=true + confirm_target=DEV). Selve kjøringen mot live gjøres etter
  merge (dry-run → write), autorisert av repo-eier i oppdragsbeskrivelsen. Merget som PR #463.
- **2026-07-02 (Fase 4 kodeside bygd, ADR 0155):** admin-innsending varsler nå Routinens
  «kjør nå»-API-trigger: ny best-effort-helper `apps/web/src/lib/pipeline-trigger.ts`
  (`ROUTINE_TRIGGER_URL`/`_TOKEN` fra miljøet; stille no-op uten konfig, kaster aldri, 5 s timeout)
  kalt fra `createRecipeSubmission` ETTER trygg lagring. Runbook med klikk-for-klikk for de to
  manuelle stegene (API-trigger på Routinen + Vercel-envs):
  `docs/runbooks/hendelse-trigget-agentkjoring.md`. Testdekket (4 tester). Merget som PR #464
  (Codex-review adressert: varselet kjøres via `after()` utenfor svar-stien).
- **2026-07-02 (Fase 2 KJØRT mot live og verifisert):** workflow `reset-recipe-catalog.yml` kjørt
  dry-run (grønn) og deretter write (run 28620997749, grønn). Verifisert over PostgREST før/etter:
  recipes 17 → 0, recipe_submissions 1 → 0, recipe_overrides/user_ratings 0; ingredients 56 → 56,
  evidence_items 1277 → 1277, source_snapshots 68 → 68. **Ren tavle for oppskrifter med hele
  ingrediens-korpuset intakt – Fase 2 komplett.**
- **2026-07-02 (Fase 3-iterasjon + Fase 5-kalibreringsbevis KJØRT):** tre nye Wikibooks-oppskrifter
  (Tzatziki, Grønnsaksuppe, Gazpacho – batch 3 i frølisten, API-verifiserte) crawlet og kjørt
  gjennom HELE pipelinen via fil-håndtrykket, som første måling etter ADR 0153/0154. Resultat
  (full rapport: `docs/reports/fase-b-kalibreringsbevis-2026-07-02.md`): alle tre til
  `needs_review` med KUN formbaserte blokkere (valgfrie/uspesifiserte linjer fra kilden);
  matcher-bommene fra Fase A er borte (agurk/dill/nepe/grønn paprika auto-hentet;
  paprika-gronn = slug-disambiguering i live drift); utstyrs-støyen ned fra ~10 falske
  advarsler per oppskrift til ≤1 grensesak; ingen falske `missing_equipment`. To målrettede
  `acquire --food-id` (yoghurt, stangselleri) + to deklarative datalån (yoghurt→ing-mvt-yoghurt,
  vineddik→eplecidereddik). Fire nye småfunn loggført i rapporten (garnityr-steg vs
  prep_cook-detektoren, «mål opp»-implikasjon, entall/flertall i reservestien, servings-anslag).
  Review-køen ligger klar i `/admin/pipeline` som EKTE A3-testmateriale for repo-eier.
- **2026-07-02 (Testbatteri, e2e-lag bygd):** `@playwright/test` + `playwright.config.ts` i
  `apps/web` (starter appen selv via webServer; `E2E_CHROMIUM_PATH` for forhåndsinstallert
  nettleser i agent-miljøer), spec-er for U1–U8 + offentlige sider (inkl. Fase 1-regresjoner:
  ingen «under utvikling»/«eksempeldata»/«testimport» i flaten), U9/U10 og A10/A1 (auth-flyter
  gated på E2E_*-legitimasjon; aldri falske rødt uten oppsett). Robust mot tom katalog. Kjørt
  grønt lokalt mot live-data ETTER nullstillingen (14 passerte / 3 ærlige hopp – tom katalog).
  Ny workflow `e2e.yml` (manuell + nattlig 03:30; laster opp rapport ved feil).

- **2026-07-03 (Publisert-kilde vs. projeksjon, ADR 0156):** Repo-eier oppdaget at `/admin/gaps` viste
  4 oppskrifter som «Publisert» selv om appen var tom. Kartlagt: den committede fil-køen
  (`data/pipeline/`) er KILDEN for «publisert» (og samtidig integrasjonstest-fixtures + seed-kilde +
  provenans, altså permanent); Supabase `recipes` er en PROJEKSJON bygd av `seed:published-corpus`.
  Fase 2-nullstillingen tømte kun projeksjonen (DB), ikke kilden. **Konklusjon: engangsartefakt av den
  manuelle nullstillingen, IKKE en drifts-tilbakevendende feil; ingen løpende GC.** En fysisk arkivering
  av fil-køen ble prøvd og FORKASTET (brøt 17 load-bearing integrasjonstester). I stedet: `/admin/gaps`
  surfacer nå bare publiserte kandidater som FAKTISK er live i DB. Durable «kun kalibrert i live-
  katalogen» (allowlist vs. delvis publisering) er en åpen repo-eier-beslutning.
- **2026-07-03 (Robusthet – utdatert server-handling):** Repo-eier fikk «Application error» ved
  innsending av oppskrift: `UnrecognizedActionError: Server Action … was not found on the server` –
  en utdatert nettleser-bundle (siden lastet før en ny deploy, action-ID-hash endret av Fase 4-endringen).
  Ingen reell kodefeil (`after()` er en gyldig eksport i Next 15.5). La til feilgrenser
  (`app/global-error.tsx` + `app/admin/error.tsx`) som fanger utdatert-handling og andre klientfeil og
  viser en vennlig «Siden ble oppdatert – last inn på nytt» i stedet for hvitskjerm (admin er ikke-teknisk).
- **2026-07-03 (Durabel live-katalog-kuratering, ADR 0157):** løser den åpne repo-eier-beslutningen fra
  ADR 0156 («kun kalibrert i live-katalogen»). Ny versjonert allowlist
  `data/pipeline/live-catalog-allowlist.json`: `seed:published-corpus` projiserer nå KUN publiserte
  oppskrifter som står på lista (fail-closed – tom/manglende liste gir 0 oppskrifter, aldri «alle»), og
  pipelinen legger selv til en oppskrift når den faktisk publiseres (det automatiske publiseringssteget
  i `pipeline` + admins `apply-recipe-reviews`-godkjenning). Dermed kan de ~17 gamle spøkelses-
  oppskriftene som lå igjen i fil-køen etter Fase 2-nullstillingen ALDRI gjenoppstå ved en seed-kjøring,
  mens hver ny kalibrert publisering flyter til live uten manuelle steg. Fil-køen (permanent: test-
  fixtures + kilde + provenans) er urørt – allowlisten er et rent projeksjonsfilter. Startverdi: tom.
  Reader i `publishedCorpusSeed.ts` (`loadLiveCatalogAllowlist` + `allowlist`-parameter), writer i
  workerens `fileStores.ts` (`appendToLiveCatalogAllowlist`), `inspect-dev-corpus` + seed-loggen speiler
  lista. Testdekket (reader/filter/writer/idempotens). lint + typecheck + repository/worker-testene grønt.
  **Codex-review (PR #468) avdekket + fikset:** allowlisten filtrerte bare upsert-fasen – seeden
  avstemmer nå OG sletter DB-oppskrifter som ikke lenger står på lista (nytt `recipesRemoved`), så
  fail-closed-garantien holder mot ENHVER DB-tilstand (standalone seed uten reset / id fjernet), ikke
  bare rett etter nullstilling.
- **2026-07-03 (Fase B-funn 1–3 kalibrert – rene detektor-endringer):** de tre småfunnene fra
  kalibreringsbeviset (`fase-b-kalibreringsbevis-2026-07-02.md`, «Gjenstående funn» 1–3) er lukket:
  garnityr-/parallellsteg-unntak i `prep_cook_inconsistency`-detektoren, «mål opp»-implikasjon for
  målebeger/måleskjeer, og entall/flertall-stammetrim i utstyrs-reservestien («suppeboller» ↔
  «suppebolle»). Ingen prompt-endring (ingen versjonsbump). Funn 4 (`servings` uten kilde) står igjen
  som del av Fase A-funn #3-oppfølgingen.
- **2026-07-03 (Fiks – agent-varsling ble aldri sendt, ADR 0158):** repo-eier satte opp API-trigger +
  Vercel-envs + redeploy, men Routinen ble aldri trigget ved innsending (heller ikke etter hard
  refresh). Årsak: varselet lå i `after()` (post-respons), som Vercel kan fryse/forkaste når
  serverless-funksjonen avsluttes etter `redirect` – varselet ble aldri utført. `createRecipeSubmission`
  **avventer** nå `triggerPipelineRun` (5 s timeout, kaster aldri) i stedet for `after()`, og viser
  utfallet i klartekst på «Ny oppskrift»-siden («agenten er varslet» / «ikke slått på i dette miljøet» /
  «varselet kom ikke fram»), så admin ser umiddelbart om oppsettet virker uten å lese serverlogger.
  Innsendingen ligger trygt lagret uansett; tidsplan-triggeren er fallback. `next build` + typecheck grønt.

