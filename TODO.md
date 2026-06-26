# TODO / Veikart

Bevisst utelatt i v1, og hva som bør komme etterpå. Hold første PR som grunnmur.

## Status (oppdatert – flere v1-utelatelser er nå bygd)

**Bygd siden første grunnmur:**
- ✅ Database/persistens: Supabase/Postgres koblet til, 36 migrasjoner (ADR 0011–0018 m.fl.).
- ✅ Autentisering og brukerkontoer: Supabase Auth (konto, favoritter, handleliste, admin). ADR 0047/0105.
- ✅ Versjonerte, kildeforankrede skåringsformler (helse `health@1.3.0` inkl. kostråd-matgruppe, miljø,
  dyrevelferd, etikk). Publiserte eksempel-/placeholderskår merkes `isExampleData` der det gjelder.
- ✅ Kontrollert datainnhenting fra godkjente kilder (Matvaretabellen, SSB, Helsedirektoratet,
  Kassalapp) – ikke fri crawling.
- ✅ Detaljsider for oppskrifter/ingredienser.

**Fortsatt bevisst ikke i drift:**
- Inngest-*kjøring* (workflow-definisjoner finnes i `apps/worker`, men ingen serve-/registrering ennå).
- Agent-kjøring i drift via direkte modell-tilkobling (kjøres i dag via Claude Code Routines, ADR 0053).
- Søk, bilder, deploy-konfigurasjon (Vercel).

## Fra kritisk gjennomgang

- [x] **`RecipeStep[]` som autoritativ steg-representasjon (ADR 0104):** koblet de allerede
      agent-genererte strukturerte stegene (ADR 0026/0064) til selve oppskriften, så de blir den
      autoritative steg-visningen i stedet for å forkastes etter utstyrsutledning. (1) Domene: valgfritt
      `Recipe.structuredSteps` (additivt/bakoverkompatibelt). (2) Pipeline: `runEquipStep` lagrer stegene
      på oppskriften; `sync-published-recipes` joiner inn de allerede-lagrede stegene fra
      `data/pipeline/steps/` via `candidateId` for eldre oppskrifter (alle 15 publiserte fikk dem). (3)
      Visning: `RecipeDetail` grupperer steg i Forberedelser/Tilbereding/Servering etter `kind` (problem
      3) og viser «Utstyr: …» per steg (problem 2); felles `resolveGuidedSteps(recipe) = structuredSteps
      ?? buildGuidedSteps`. (4) Matlagingsmodus bruker samme autoritative steg. Løser de observerte
      problemene «beholdere ikke forklart» og «forberedelse/tilbereding ustrukturert» ved roten. Live
      verifisert (pannekaker viser utstyr per steg). GJENSTÅR: agent-generering av steg krever
      modell-tilkobling; per-steg-timere/sensoriske signaler i visningen.
- [x] **Review-deteksjon: ubrukt ingrediens (`unused_ingredient`, ADR 0102/0104):** søsteren til
      `unused_equipment`. En ingredienslinje som aldri refereres av et HANDLINGSsteg i `structuredSteps`
      («finn fram»-stegene lister alt og teller ikke) flagges som `warning` for admin. Pynt hoppes over;
      tom/ukjent `structuredSteps` gir ingen funn.
- [x] **Review-deteksjon: feilplassert steg (`prep_cook_inconsistency`, ADR 0102/0104):** et
      forberedelsessteg (kutting/oppmåling/forvarming) som står ETTER at tilberedingen allerede har
      begynt – eller et tilbereding-steg etter servering – flagges som `warning`. Den faseinndelte
      visningen (`STEP_PHASES`) ville ellers rykke et slikt steg ut av sin egen sekvens; deteksjonen
      bruker NØYAKTIG samme fase-inndeling (løftet til domenet: `STEP_PHASES`/`stepKindPhaseRank`/
      `stepKindPhaseTitle`, delt mellom `RecipeDetail` og detektoren). Sammenligner hvert stegs fase-rang
      mot høyeste passerte fase i `order`-sekvensen. «Finn fram»-steg har ingen fase og hoppes over.
      Koblet inn i review-steget (`apps/worker/pipeline/steps.ts`). 8 nye tester.
- [x] **Review-deteksjon: manglende dyrevelferdsdata (`missing_welfare`, ADR 0075/0102):** første
      DATA-avhengige detektor. For hver ingredienslinje slår review-steget opp kategorien (animalsk via
      `isWelfareApplicableCategory`) og om det finnes velferdsbevis; en animalsk linje uten bevis flagges
      som `warning`. Kategori-gatingen unngår de falske positivene som blokkerte `missing_nutrition`
      (plante-/vann-/krydderlinjer er aldri velferdsrelevante). Regelen er ren
      (`detectMissingWelfareReviewIssues`); stores-oppslagene gjøres i pipeline-laget. Gjenstår av
      definerte, ennå ikke produserte issue-kinds: `missing_nutrition`/`-environment`/`-price`
      (data-avhengige – krever en ren måte å skille ekte hull fra næringsfrie/uaktuelle varer),
      `composite_ingredient`, m.fl. Og effektuering av `enter_data`/`borrow_data` så hullene kan TETTES
      fra UI (ikke bare avvises).
- [x] **Apply-loop lukket for `unused_equipment` (ADR 0102/0103):** `planReviewResolutions` effektuerer
      nå `remove` også på `equipment`-issues (fjerner utstyret fra `recipe.equipment`), ikke bare på
      ingredienslinjer. `structuredSteps` invalideres da (de bærer eget steg-utstyr + et
      gather_equipment-steg som ellers kunne vist det fjernede utstyret – Codex P2); de re-genereres
      autoritativt ved neste kjøring, visning faller tilbake til deterministisk utledede steg. Stale/ukjent
      utstyrsnavn hoppes over med grunn. Tester for fjerning, step-invalidering og stale navn.
- [x] **Kind-bevisst resolusjons-skjema:** admin-skjemaet (`/admin/pipeline/[candidateId]`) tilbyr nå kun
      de handlingene apply-laget faktisk effektuerer for hver issue-type (`resolutionActionsForIssueKind`
      i domenet), med primærhandlingen som standardvalg, og viser «sett mengde»-feltene kun når set_quantity
      er relevant – før defaultet skjemaet alltid til «sett mengde» med mengdefelt, også for utstyr/steg.
      Gjenstår av ikke-effektuerte resolusjonshandlinger: `choose_match`/`enter_data`/`borrow_data`/
      `incorporate_subrecipe`/`edit_steps` (kobles på med sine issue-typer).
- [x] **«Min handleliste» – planlagte retter + utledet handleliste (ADR 0086):** innlogget bruker kan
      trykke «Legg til i handleliste» på oppskriftskortene i «Hva kan jeg lage?» (under «x % dekket»).
      Retten havner under «Planlagte retter» på konto-siden, og ingrediensene brukeren manglet samles
      på en handleliste – summert på tvers av retter, sortert etter kategori, med avkryssingsbokser og
      et grovt prisanslag per ingrediens (+ samlet sum) fra Kassalapp-kiloprisen (samme lav–høy-bånd
      som kilopris-kortet). Fjerner man en rett, trekkes bare dens fraksjon fra (lista UTLEDES fra de
      gjenværende rettene; ingen lagret sum). Lagring: `shopping_lists` (én jsonb-rad per bruker,
      per-bruker-RLS, ryddes ved kontosletting) + `SupabaseShoppingListRepository`; domenemodell
      `ShoppingList`/`PlannedRecipe`; ren `aggregateShoppingList`. 16 nye tester. GJENSTÅR: ev. vise
      stk/fedd der det er naturlig (mengder vises i gram nå), og dele handlelista uten innlogging.
- [x] **Fase 1:** publiseringsport (`status`), merking på entitetsnivå (`isExampleData`),
      seed-validering i CI, confidence-rubrikk og kandidatkilder dokumentert.
- [x] **Fase 2:** provenance-felter i datamodellen (Score-subjekt/basis/dataVersion,
      EvidenceItem-subjekt/valueBasis, SourceMetadata-tier/snapshot/metode); se ADR 0003.
- [x] **Fase 3:** agent/pipeline-provenance — `ProvenanceRun`/`AgentStep`/`AgentOutput`/`PromptVersionRef`/`ModelRef`/`InputSnapshotRef` i domenet; se ADR 0004. `provenanceRunId` koblet inn i produserte entiteter ved persistens i Fase 8B-2C-ii-d (ADR 0019).
- [x] **Fase 4:** repository-lag som tvinger validering før lagring (`packages/repository`: generisk `Repository<T>`, in-memory-impl, feilklasser); se ADR 0005. Supabase/Postgres-implementasjon på plass (Fase 8B); `provenanceRunId` koblet inn i entiteter (Fase 8B-2C-ii-d).
- [x] **Fase 5:** `stk`-enhet (ADR 0006) med mengdekonsistens-`refine` på `RecipeIngredient`, Next-spesifikk ESLint, og attributt-nivå provenance `AttributeProvenance` (ADR 0007). Gjenstår: tetthetsbasert `ml`→`g`, og å ta `AttributeProvenance` i bruk for eksisterende faktatall.
- [x] **Fase 6:** kilderegister `SourceRecord` (ADR 0008) med vurderingsstatus (candidate/approved/restricted/rejected), kontrollert vokabular og `SourceMetadata.sourceRecordId`; konkret kandidatkildeliste dokumentert. Gjenstår: faktisk lisens-/bruksrettsvurdering før noen kilde settes til `approved`.
- [x] **Fase 7:** ID-strategi (ADR 0009: bred `Id` + `Uuid`/`ProductionId` + fixture-mønster) og kontrollert enhetsvokabular `EvidenceValueUnit` for `EvidenceItem` (ADR 0010); refine krever `valueUnit` + `valueBasis` for tallbevis.
- [x] **Fase 8A:** persistensdesign – Postgres-skjemaforslag (`docs/architecture/database-schema.md`), ADR 0011, og repository-policy-typer (`ProductionRepositoryPolicy`, `ReferenceValidationPolicy`, `RepositoryContext`, `ProductionRepositoryOptions`) + `idMeetsPolicy`. Ingen DB-tilkobling.
- [x] **Fase 8B-1:** Supabase-klient (server-side, service-role), `.env.example`, migration for `source_records` (RLS server-only), og `SupabaseSourceRecordRepository` (valider → krev UUID → skriv via port → returner domenetype); se ADR 0012.
- [x] **Fase 8B-2A:** Supabase-persistens for `source_snapshots` og `evidence_items` (migrasjon, mapping, repositoryer, `ReferenceChecker` for approved-kilde/snapshot-eksistens); se ADR 0013.
- [x] **Fase 8B-2B:** Supabase-persistens for `ingredients`, `ingredient_evidence` og `ingredient_aliases` (migrasjon, mapping, repositoryer, UUID-policy på refererte id-er); se ADR 0014.
- [x] **Fase 8B-2C-i:** Supabase-persistens for `recipes` + `recipe_ingredients` (atomisk RPC, komposittnøkkel `(recipe_id, position)`, kilde-/UUID-/referansesjekk); se ADR 0015.
- [x] **Fase 8B-2C-ii-a:** Supabase-persistens for pipeline-provenance (`provenance_runs`, `agent_steps`, `agent_outputs` + join-tabeller, atomisk RPC); se ADR 0016.
- [x] **Fase 8B-2C-ii-b:** Supabase-persistens for `scores` (ScoreRecord-innpakning, polymorf subject, provenanceRunId-referansesjekk); se ADR 0017.
- [x] **Fase 8B-2C-ii-c:** Supabase-persistens for `attribute_provenance` (+ koblingstabellene
      `attribute_provenance_evidence`/`attribute_provenance_sources`, atomisk RPC, egen
      `AttributeReferenceChecker`, UUID-/referansesjekk); se ADR 0018.
- [x] **Fase 8B-2C-ii-d:** valgfri `provenanceRunId` på `Ingredient`/`Recipe`/`EvidenceItem`
      (domene + nullable `provenance_run_id`-FK + mapping + repository-referansesjekk via delt
      `ProvenanceRunReferenceChecker`); ingen backfill, ikke obligatorisk ennå; se ADR 0019.
- [x] **Fase 9A:** stabilisering/audit av persistenslaget (`docs/architecture/persistence-audit.md`):
      verifisert migrasjonsrekkefølge, EXECUTE-policy, repository-kontrakt, read-id-guards og
      duplikathåndtering; rettet utdaterte SQL-blokker i skjemadokumentet. Oppfølgingsfunn under.
- [x] **Fase 9B-1:** integrasjonstest av migrasjonene i CI (`migrations`-jobb mot ephemeral
      `postgres:16` + `supabase/test/` med `prepare.sql`/`run-migrations.sh`/`verify.sql`):
      kjører alle migrasjonene i rekkefølge og verifiserer tabeller/RLS/RPC/EXECUTE-policy.
- [x] **Fase 9B-2A:** samlet de strukturelt like `provenanceRunExists`-portene til én delt
      `ProvenanceRunReferenceChecker`; fjernet `ScoreReferenceChecker` og lot
      `AttributeReferenceChecker` utvide den delte porten. Ingen semantikkendring.
- [x] **Fase 9B-2B:** harmonisert referanse-eksistenssjekk i repository-laget (ADR 0020): valgt
      pre-sjekk-policy (eksplisitt i domenet / brukbar feil / ikke-FK polymorf), smale porter, og
      pre-sjekk innført for `Ingredient`/`Recipe`/`ProvenanceRun`/`IngredientAlias`/`SourceSnapshot`.
      DB-FK fortsatt autoritativt. Ingen domene-/migrasjons-/RPC-endring.
- [x] **Masseberegning (volum→masse):** forklarbart, testet masselag i `@etisk-mat/scoring`
      (`resolveIngredientMassGrams`/`resolveRecipeIngredientMasses`/`estimateRecipeTotalMassGrams`)
      som bruker `densityGramPerMl` for `ml`→`g`, med strukturerte resultater (`missing_density`/
      `missing_ingredient`). Byggesteg for masse-vektet aggregering. Ingen DB-/skåringsformel-endring.
- [x] **Skåringsmetodikk dokumentert som forslag** (`docs/scoring/proposals/`): helse, miljø,
      dyrevelferd, etikk, oppskriftsaggregering, hedonisme – med vekter, kildehierarki og åpne
      beslutninger til repo-eier.
- [x] **Velferdsrubrikk `welfare-rubric@0.1.0` (godkjent, ADR 0038):** `mapFishWelfareRubric` i
      `@etisk-mat/scoring` avbilder rådata (sjøfasedødelighet) → `wq_*`-delskårer via vedtatt kurve
      (≤5 %→70, 10 %→45, 15 %→25, ≥20 %→10) + sjablonger; importlaget kaller den i stedet for å
      hardkode `wq_*`. Gjenstår mot 1.0.0: egne bevistyper for lus/vannkvalitet (strammer
      sjablongene), `wq_health`-bidrag fra sår/deformiteter, rubrikker for landdyr/villfanget fisk.
- [x] **Miljøskår på eksempel-oppskriftene:** eksempel-ingrediensene (havregryn/gulrot/linser/
      rapsolje/egg) har nå kildebelagte Poore & Nemecek-miljøbevis, så begge eksempel-oppskriftene
      får reell `environment-recipe@1.0.0`-skår med P&N-attribution (ikke lenger «ikke vurdert»).
      vitest fikk `@/`-alias (speiler Next) så app-laget kan integrasjonstestes.
- [x] **Kildebelagt miljø-/velferdsimport (lite utvalg):** `apps/web/src/data/sourced-impact.ts`
      importerer Poore & Nemecek-miljøtall (kg_co2e/m2_land per kg) for demo-ingrediensene +
      oppdrettslaks, og Fiskehelserapport-baserte wq_*-velferdsdelskårer for oppdrettslaks – som
      validerte `EvidenceItem` mot de godkjente kildene. Demo-oppskriften får nå BÅDE helse- og
      miljøskår i appen. Forbehold: tall transkribert manuelt uten nettilgang (verifiseres mot
      kilden, moderat confidence), og wq_*-avbildningen er foreløpig/konservativ (ikke ratifisert
      rubrikk – se review-doc). Gjenstår: verifisere tall mot kildene, ratifisere mortalitet→wq_*-
      rubrikk, og surface laks-/velferdsdemo i appen.
- [~] **Admin-flate i appen + ingrediens-reviewkø (ADR 0059, repo-eier-beslutning):** start gjort –
      read-only `/admin`-landingsside + `/admin/pipeline`-dashbord som leser den fil-baserte
      pipeline-køen (`data/pipeline/`) på byggetidspunktet og viser kandidater i innboksen/under
      prosessering + ingrediens-reviewkøen (nye kanoniske ingredienser med kanoniseringsforbehold).
      Ikke i nav, nås via adresse, ingen passordbeskyttelse foreløpig (som ønsket).
      GJENSTÅR (eget byggesteg + ARKITEKTURVALG repo-eier): handlings-/skrive-pathen – admin skal
      ALDRI redigere JSON manuelt, men via UI kunne (a) godkjenne auto-match-forslag eller velge
      match manuelt fra kategorisortert liste over alle kanoniske ingredienser, (b) se/forvalte
      innboks + prosessering, (c) redigere ferdige oppskrifter (legge til/fjerne/endre
      ingredienser, utstyr, matlagingssteg). Krever et SKRIVBART lager (Vercel-FS er read-only):
      enten fil+PR-modellen (ADR 0053, handlinger → commits) eller flytte pipeline-/review-
      tilstanden til Supabase. Forslag til flere admin-funksjoner: bulk-godkjenning, søk/filtrering
      i reviewkøen, forhåndsvisning av oppskrift slik den blir publisert, manuell trigging av
      pipeline-steg, og audit-logg over admin-handlinger. Auto-match-terskel + review-kø-ruting i
      kanoniseringssteget hører til her.
- [~] **Omtrentlig oppskriftsskåring ved uspesifiserte mengder (ADR 0059, repo-eier-beslutning):**
      start gjort – ren visningsformatering `formatNutritionValue` + `APPROXIMATE_NUTRITION_DISCLAIMER`
      (tilde + 2 gjeldende siffer: «~ 280 kcal», «~ 3,5 g»; forbehold om grovt estimat).
      GJENSTÅR: selve skåringssteget (`evidence_gathered → scored`) som kjører `health-recipe@1.0.0`
      på ESTIMERT masse, et versjonert/dokumentert sjablong-/estimert-masse-lag (inkl. `gramPerPiece`
      for `stk` og tetthet for `ml` – data som mangler på Matvaretabellen-ingrediensene), flagging av
      skåren som `approximate`, og en modelleringsbeslutning om kilden for sjablongverdiene (standard
      porsjonstabell vs. per ingrediens). Sjablong brukes KUN i bakgrunnen, aldri som vist
      ingrediensmengde (forenlig med ADR 0054).
- [x] **Vis publiserte oppskrifter i appen + «Sist oppdatert» (ADR 0071):** `recipeViews` bygges nå fra
      `data/pipeline/recipes/` (status `published`) via `pipelineRecipeView` (Matvaretabellen-navn +
      reberegnede *-recipe@1.0.0-skårer fra helse/miljø-bevis). Eksempel-/demo-oppskriftene er fjernet
      fra visningen (dataene beholdes for dev-seed/ingrediens-sider). Oppskriftssiden viser «Sist
      oppdatert dd.mm.åååå» (= publiseringsdato; oppdateres når innhold/skårer endres). Vercel-bunting
      via `outputFileTracingIncludes`. GJENSTÅR: ingrediens-detaljsider for `ing-mvt-*`, per-porsjon-
      næringstabell for pipeline-oppskrifter, og opprydding av nå-ubrukt `factual-nutrition.ts`.
- [~] **Mot første publiserte oppskrift (repo-eier-beslutning: senk bar + ærlige merker + wire miljø):**
  - [x] **Delt miljø-/velferds-evidens + miljøskår i pipelinen (ADR 0069):** flyttet den kildebelagte
        evidensen (Poore & Nemecek/AGRIBALYSE/DeDuCE + velferd) til delt pakke `@etisk-mat/impact`
        (web re-eksporterer). `EvidenceStorePort.environmentFor` + `runScoreStep` slår sammen helse- og
        miljøbevis, så importerte oppskrifter får MILJØ- + ETIKKskår, ikke bare helse. Målt plantebasert
        rett: helse 47 % / miljø 64 % / etikk 55 % confidence (samlet ≈ 47 %).
  - [x] **Sett v1-publiseringsterskel + publiser en ekte oppskrift (ADR 0070):** `MIN_PUBLISH_CONFIDENCE`
        senket til 0,4 (dokumentert v1-verdi, bundet til helse-confidence-taket). Plattformens FØRSTE
        publiserte, kildebelagte oppskrift: **«Rød linsegryte med gulrot»** (repo-eiers egen, plantebasert)
        kjørt hele veien gjennom pipelinen → `published` (helse 90@47 %, miljø 67@56 %, etikk 77@51 %,
        dyrevelferd N/A; massedekning 100 %; ærlig merket grovt anslag). GJENSTÅR: heve taket når flere
        helse-delskår-bevistyper innføres; surface publiserte pipeline-oppskrifter i web-appen.
- [x] **Oppdateringsagenten – re-vurdering av publiserte oppskrifter (ADR 0068):** `pnpm pipeline
      reassess [--dry-run]` skanner publiserte kandidater, finner dem med utdaterte skårer (eldre
      formelversjon enn gjeldende `FORMULA_VERSIONS`) og re-innta dem `published → evidence_gathered`,
      slik at bevis → skåring → forklaring → utstyr → review kjøres på nytt og re-publisering går gjennom
      samme publiseringsgate (ingen snarvei). Ren planlegger (`planReassessment` + `isScoreStale`,
      dimensjoner uten oppskrifts-formel regnes aldri utdatert) + tynt CLI-lag. 9 tester. GJENSTÅR:
      trigger også på endret ingrediens-sammensetning (koble til `apply-reviews`) og ny kildeevidens
      (monitor-agenten), og en orkestrator som kjører hele re-kjøringen automatisk.
- [x] **Realiser review-beslutninger på korpuset (ADR 0067):** `pnpm pipeline apply-reviews [--dry-run]`
      leser admins beslutninger fra Supabase og anvender dem på fil-køen: `matched_existing` peker
      oppskriftslinjer om til match-målet og sletter utkastet, `rejected` sletter utkastet (advarer hvis
      en oppskrift fortsatt refererer det), `approved_new` beholdes. Ren planlegger
      (`planReviewApplication`) + tynt I/O-lag (`handleApplyReviews`, injiserbar beslutningskilde);
      idempotent. 8 tester. GJENSTÅR: re-prosessering av berørte kandidater (oppdateringsagent),
      opprydding av oppskrifter som refererer avviste ingredienser, og å skrive `approved`-ingredienser
      inn i et Supabase `ingredients`-lager som web leser fra.
- [x] **Supabase-admin – oppskrifts-reviewkø (ADR 0082):** `/admin/pipeline/[candidateId]` (dynamisk)
      lar admin vurdere en `needs_review`-oppskrift: ser hvorfor den ble holdt tilbake (gatens blockers
      + skeptikerens påkrevde handlinger), skårene (grovt estimat + confidence), forklaringen og selve
      oppskriften, og tar avgjørelsen Godkjenn/Forkast (+ notat, «Angre»). Domenemodell
      `RecipeReviewDecision` (én per kandidat) + `SupabaseRecipeReviewDecisionRepository` (upsert på
      `candidate_id`), tabell `recipe_review_decisions`. Rene hjelpere enhetstestet; degraderer pent uten
      Supabase. Effektueres av `pnpm pipeline apply-recipe-reviews` (godkjent → `needs_review → reviewed →
      published` med skårene påført; avvist → `rejected` + arkiv), deretter `pnpm --filter @etisk-mat/web
      sync:recipes` for å bake oppskriften inn. GJENSTÅR: admin-auth; trigge apply + sync automatisk
      (Routine) i stedet for manuelt; redigering av ferdige oppskrifter (ingredienser/utstyr/steg).
- [x] **Supabase-admin, byggekloss 2 – review-kø-UI (ADR 0066):** `/admin/ingredients` (dynamisk) lar
      admin godkjenne som ny / slå sammen (nedtrekk gruppert etter kategori over hele korpuset) /
      avvise hvert ventende ingrediens-utkast, med «Angre». Server actions
      (`decideIngredient`/`undoDecision`) skriver til `SupabaseIngredientReviewDecisionRepository` via
      service-role; køen = fil-utkast uten beslutning (`splitReviewQueue`). Rene hjelpere er enhetstestet,
      siden degraderer pent uten Supabase. GJENSTÅR: admin-auth; en «apply»-jobb som realiserer
      `matched_existing`/`rejected` i fil-køen/korpuset; rikere match-forslag (fuzzy); oversikt over
      `needs_review`-oppskrifter + redigering av ferdige oppskrifter (ingredienser/utstyr/steg).
- [x] **Supabase-admin, byggekloss 1 – review-beslutnings-persistens (ADR 0062):** «Supabase som
      fasit, filer som innboks». Domenemodell `IngredientReviewDecision` (én per ingrediens;
      approved_new/matched_existing/rejected, Zod-håndhevet match-paring) + hjelper
      `pendingReviewIngredientIds`; Supabase-tabell `ingredient_review_decisions` (unik per
      ingrediens, RLS server-only, CHECK-paring, CI-verifisert i `migrations`-jobben);
      `SupabaseIngredientReviewDecisionRepository` (valider → UUID-policy på id → upsert på
      ingredient_id). Tester for domene + repository (in-memory fake-store).
- [x] **Review-steget i pipelinen (ADR 0052 steg 14 / ADR 0065):** `equipped → reviewed`, deretter
      `reviewed → published` eller `reviewed → needs_review`. To deler: (1) KI-skeptiker
      (`runSkepticReview`, fil-håndtrykk, run-type `evidence_review`) angriper evidenspakken og kan
      sette publiseringsblokkere, og (2) den DETERMINISTISKE publiseringsgaten (`evaluatePublication`,
      ADR 0022) avgjør forutsigbart om retten kan publiseres (kilde + ikke-eksempeldata + samlet
      confidence ≥ 0.6 + begge forklaringer + ingen røde flagg). Samlet confidence = laveste delskår
      (`recipeOverallConfidence`). Slipper gaten retten gjennom, påføres skårene og `status` settes til
      `published`; ellers `needs_review` (forkaster ALDRI automatisk – en skeptiker-fail betyr «trenger
      bedre grunnlag», ikke ugyldig rett). Lagres i `data/pipeline/reviews/`. CLI: `submit --step
      review`. Lasagnen → `needs_review` (lav confidence, kun helse skåret) – det ærlige utfallet.
      **Vurderingshalvdelen er nå komplett.** Gjenstår utenfor pipelinen: Supabase admin-kø (ADR 0059)
      for `needs_review`, og oppdateringsagenten (`published → evidence_gathered`).
- [x] **Utstyrssteget i pipelinen (ADR 0052 steg 13 / ADR 0064):** `explained → equipped`. KI-steg
      (fil-håndtrykk): `generateGuidedSteps` (run-type `guided_step_generation`, prompt
      `guided-step-generation@0.3.0`) gjør rettens fritekst-trinn om til strukturerte `RecipeStep`
      med utledet utstyr og mellomlagringsbeholdere (beholder-reglene R1–R10) og posisjonsbaserte
      ingrediensreferanser. Nytt domeneskjema `RecipeStepGenerationResult` (`recipeStepGenerationSchemaFor`
      binder posisjonsreferanser til oppskriftens ingredienslinjer; order 0-basert og fortløpende;
      `gather_equipment` påkrevd; aldri `published`). Utstyrslista utledes DETERMINISTISK fra stegene
      og skrives på `recipe.equipment`; stegene lagres i `data/pipeline/steps/`. CLI: `submit --step
      equip`. Lasagnen utstyrt: 22 steg, 17 utstyr/beholdere. (Etterfølges av review-steget, ADR 0065.)
- [x] **Beholderbruk inn i selve oppskriftsteksten (R11, repo-eier-tillegg, ADR 0052 §3 / steg 13):**
      utstyrsagenten (`guided-step-generation@0.4.0`) skriver nå mellomlagringen EKSPLISITT inn i
      trinnteksten (`RecipeStep.text`), ikke bare på utstyrslisten: hvert forberedelsessteg avsluttes
      med hvor det klargjorte havner i en navngitt beholder («Hakk løken og ha den i en bolle.»;
      hvitløk + ingefær i felles bolle; krydder i egen liten skål), og tilberedingstrinnene henter fra
      de navngitte beholderne. Selvforklarende standardredskap (kniv, panne, stekespade) skal IKKE stå
      i teksten – det hører kun hjemme på utstyrslisten (R10). Forberedelse i beholdere er nettopp den
      mise en place folk flest hopper over, og som appen skal lære dem. Prompt bumpet 0.3.0 → 0.4.0;
      tester + ADR 0052 §3 oppdatert.
- [x] **Forklaringssteget i pipelinen (ADR 0052 steg 12 / ADR 0063):** `scored → explained`.
      KI-steg (fil-håndtrykk): `generateExplanation` skriver kort + teknisk forklaring av det
      DETERMINISTISK byggede skåringsgrunnlaget (`recipeAssessmentSummary`), uten nye vurderinger.
      Lagres i `data/pipeline/explanations/`. CLI: `submit --step explain`. Lasagnen forklart
      (ærlig om grovt estimat / lav confidence). Begge forklaringene publiseringsgaten krever finnes
      nå. Gjenstår: skeptiker → publiseringsgate.
- [x] **Skåringssteget i pipelinen (ADR 0052 steg 10–11 / ADR 0061):** `evidence_gathered → scored`
      (evt. `→ rejected` via etikk-gaten). Deterministisk `runScoreStep` kjører de ratifiserte
      `*-recipe@1.0.0`-formlene (`recipeScoresV1`) over rettens masse-løste, kildebelagte
      ingredienser og lagrer skårene i `data/pipeline/scores/`. Manglende data senker confidence
      («grovt estimert»), holder aldri retten tilbake. Masselaget bruker nå `gramPerPiece` for
      `stk`-linjer (ADR 0060-oppfølging). CLI: `submit --step score` (deterministisk). Lasagnen
      skåret: helse 63/100, lav confidence (massedekning 48 %). Gjenstår i vurderingshalvdelen:
      forklaring → utstyr → skeptiker → publiseringsgate; samt Supabase admin-skrivepath.
- [x] **Enhets-semantikk for `stk` som ikke er «hel vare» (f.eks. hvitløk «fedd») (ADR 0099):** nytt
      valgfritt felt `countedUnit` («fedd»/«skive»/«båt») på `RecipeIngredient` markerer at en
      `stk`-linje teller DELER av den hele varen. Masselaget bruker da ikke `gramPerPiece` (hel vare):
      linjen må bære eksplisitt `canonicalQuantity` i gram, ellers degraderer den til
      `missing_canonical_mass` (aldri overestimat). De to fedd-linjene i korpuset (lasagne, pico) fikk
      `countedUnit` + eksplisitt gram; visningen + matlagingsmodus viser «2 fedd» og utelater det
      villedende «~X g»-hintet; `recipe-standardization@0.7.0` instruerer nye importer. Domene- og
      masse-tester lagt til.
- [x] **Masse­oppløsning fra porsjonsdata (ADR 0060):** standard porsjonstabell = Matvaretabellens
      egne `portions`. Lagret i snapshoten (utenfor nærings-hashen, så bevis-provenance er bevart),
      og `mapFood` setter `densityGramPerMl` (fra dl-porsjon) + `gramPerPiece` (kun fra ekte
      `portionName: "stk"`; skje/glass/porsjon utelates – Codex P2), med eget bevis +
      AttributeProvenance så masse-gaten ser dem som kildebelagte. Forutsetning for masse-vektet
      skåring. Gjenstår:
      selve skåringssteget (`evidence_gathered → scored`) med sjablong + «grovt estimert»-merking
      for uspesifiserte mengder, og Supabase admin-skrivepath (repo-eier valgte Supabase).
- [x] **Matvaretabellen-korpuset utvidet – «åpne datakranen» (ADR 0058):** den kontrollerte
      Matvaretabellen-snapshoten gikk fra 5 til 22 håndplukkede basisvarer (kontrollert henting fra
      godkjent API, lisens tillater mellomlagring; de 5 opprinnelige radene bevart byte-identisk).
      Korpuset er reframet fra «testfixture» til kuratert, voksende nærings­korpus (skjematak 5→500;
      aldri fullimport). Lasagne-kandidaten re-prosessert mot det utvidede korpuset (oppdaterings-
      mønsteret): re-kanonisert (18/19 ingredienser matcher nå Matvaretabellen) + bevis kjørt på
      nytt ⇒ **18/19 dekket**, eneste hull er Vann (næringsfritt). Test-tellere oppdatert (22
      ingredienser / 198 bevis / 22 snapshots; eksempel-seed 23/25). Gjenstår mot full autonomi:
      auto-utvidelse av korpuset når bevis-steget rapporterer hull, og kildedata for miljø/velferd.
- [x] **Datainnhentingsagent for ernæring (ADR 0073):** automatiserer «åpne datakranen». CLI
      `pnpm --filter @etisk-mat/matvaretabellen acquire -- --name "X" [--food-id Y] [--category Z]
      [--dry-run]` henter LIVE fra det godkjente API-et og føyer én ny matvare om gangen til korpuset
      (snapshot-rad + mapping, begge committet). Tynt nettverkslag (`api.ts`); ren matcher
      (`matchFood.ts`, foretrekker råvaren, nekter å gjette – usikre treff → review med `--food-id`);
      ren mapper (`acquireFood.ts` → validert `SnapshotRow` + foreslått `IngredientSelection`).
      Importen slår sammen `INGREDIENT_SELECTION` ∪ `ACQUIRED_SELECTION`; auto-hentede ingredienser er
      `needs_review`, ikke eksempeldata, aldri auto-`published`. Seed-/tellings-tester avleder nå
      korpus-tellingene fra importen (innhenting bryter ikke CI). Første agent-hentede matvare: squash
      (06.085). To live-data-bugs fanget ved å kjøre agenten: `/\brå\b/` (å ∉ `\w`) → token-sjekk;
      `inferCategory` en-sifret gruppe («6.2») → normaliser + null-padd. Fortsatt KUN `nutrition`,
      ingen runtime-nettverk. GJENSTÅR: tilsvarende agenter for miljø/dyrevelferd/pris, og å koble
      innhentingen automatisk inn i pipelinens kanonisering→bevis-steg.
- [x] **Datainnhentingsagent for miljø (Poore & Nemecek, ADR 0074):** P&N-resultattabellen er trukket
      ut til et committet, verifisert snapshot (43 produktkategorier × 5 per-kg-metrikker; uttrekket
      verifisert mot fasitverdiene). Innhentingen = mapping ingrediens → P&N-produktkategori:
      `buildPooreNemecekEvidence` (ren), `suggestPooreNemecekProduct` (matcher) og CLI
      `pnpm --filter @etisk-mat/impact acquire-environment`. Impact-pakken lest om til snapshot +
      kuratert/auto-hentet mapping (atferdsbevarende for eksisterende ingredienser). Miljødekningen i
      korpuset gikk 4 → 18 mvt-ingredienser (proxy-valg merket; ærlige hull: salt/pepper/muskatnøtt/
      basilikum/smør). P&N = 60 % av miljøvekten ⇒ reell, publiserbar miljøskår.
- [x] **Miljødekning rundet ut – AGRIBALYSE + DeDuCE (ADR 0074-oppfølging):** de 18 dekkede mvt-
      ingrediensene fikk også AGRIBALYSE-økotoksisitet (CTUe/kg, EF 3.1; verifisert mot kilden via
      `scripts/verify-agribalyse-ecotox.py`) og DeDuCE-biodiversitetsrisiko (temperert → low, meieri
      m/ soyafôr → moderate, soya → very_high). Med P&N (60 %) + økotoks (10 %) + biodiversitet (20 %)
      har de nå inntil ~90 % miljø-indikatordekning. GJENSTÅR: norsk logistikk-delskår; koble
      innhenting inn i pipelinen; re-skåre publiserte oppskrifter ved økt dekning.
- [x] **Dyrevelferds-innhentingsagent – melkeku (ADR 0075):** ny velferdsrubrikk
      `welfare-rubric-cattle@0.1.0` (kvalitativt forankret på norske velferdsfakta: løsdrift-/beitekrav,
      DVP storfe, god dyrehelse; konservativ, lav confidence; kalv-separasjon notert som etikklag-
      forhold). De fire meieri-ingrediensene (melk, smør, parmesan, gulost) får nå wq_*-velferdsbevis
      (kilde Animalia, allerede godkjent). `welfareFor` koblet inn i pipelinens skåringssteg
      (EvidenceStorePort + runScoreStep + fileStores, samme mønster som miljø i ADR 0069), så retter
      med meieri får en reell velferdsskår. CLI `pnpm --filter @etisk-mat/impact acquire-welfare`.
      GJENSTÅR: rubrikker for gris/slaktekylling; kvantitative ankre; re-skåring ved økt dekning.
- [x] **Auto-innhenting av nye ingredienser før kanonisering (ADR 0076):** `pnpm pipeline
      acquire-gaps --candidate <id> [--dry-run]` kobler innhentingen INN i pipelinen (lukker gapet
      fra ADR 0073/0058). Kjøres på `deduped`: renser et navn fra hver ingredienslinje
      (`parseIngredientName`; matcheren ble hardet mot bearbeidede varianter i stedet for risikabel
      entallsnormalisering), matcher mot det live katalogen (`bestAutoMatch`, nekter å gjette), og
      henter entydige nye basisvarer inn på TVERS av dimensjonene FØR kanonisering
      (acquire-before-canonicalize) – ernæring (live) + miljø P&N + biodiversitet. Kategorien
      raffineres fra P&N-produktet (`pooreNemecekProductCategory`) når matvaregruppe-utledningen gir
      «annet» (f.eks. matvaregruppe 06 → grønnsak/frukt/belg). Dyrevelferd hentes IKKE automatisk
      (norsk-spesifikk rubrikk → meieri flagges for manuell vurdering); manglende dimensjoner
      rapporteres «DELVIS». Biodiversitet ble datadrevet (ny `acquired-biodiversity-selection.json` +
      `suggestBiodiversityRisk`, primært fra P&N-produktet), slik at auto-hentede varer ikke
      gjenskaper Codex-P2-en (ufullstendig miljødekning). Tvetydige/bearbeidede varer hentes IKKE –
      faller trygt til kanonisering/review. Validert LIVE: ovnsbakte rotgrønnsaker hentet pastinakk +
      kålrot automatisk → publisert (#173). GJENSTÅR: AGRIBALYSE-økotoksisitet er fortsatt manuell
      (verifikasjonsgate); de manuelle `acquire-environment`/`acquire-welfare`-CLI-ene bør dele de
      gjenbrukbare kjernene; auto-reskåring når dekningen øker.
- [~] **Innhenting fra offentlige data – SSB (pris) + Helsedirektoratet (metodikk) (ADR 0077):** ny
      pakke `@etisk-mat/public-data`. SSB (`price`, NLOD/CC BY) er ÅPEN og hentet LIVE: tynt
      PxWebApi-lag + ren JSON-stat2-parser + committet, hashet snapshot av konsumprisindeks per
      matvaregruppe (tabell 14700, COICOP 01.1.1–01.1.9 + totaler, siste måned 2026M05 – fant at
      03013 ble avsluttet 10.02.2026 og byttet til 14700). Gir prisnivå/-utvikling, ikke butikkpris
      per ingrediens. CLI `acquire-ssb-price`. Helsedirektoratet (`scoring_methodology`, NLOD) har en
      nøkkel-gated klient klar (`acquire-helsedir`), men API-et krever en abonnementsnøkkel (Azure
      APIM) – feiler trygt/forklarende uten, fabrikkerer aldri data. 17 tester. GJENSTÅR: (a)
      MANUELT/repo-eier: skaff `HELSEDIR_SUBSCRIPTION_KEY` på utvikler.helsedirektoratet.no; (b) en
      ratifisert, versjonert pris-formel som bruker SSB-nivå/-utvikling + koble pris inn i
      oppskriftsaggregeringen; (c) mappe Helsedir kostråd/referanseverdier til helseskår-metodikk når
      nøkkel finnes.
- [~] **Kr per porsjon-estimat fra Kassalapp (ADR 0078, repo-eier-beslutning):** pris som FAKTATALL
      (kr/porsjon), ikke en «dyrt/billig»-skår (ADR 0036-ånd). Prisformelen fantes allerede
      (`estimateRecipePricePerServing`, masse-vektet, ingen skår); det som manglet var prisDATA.
      Repo-eier skaffet Kassalapp-API-nøkkel (faktiske butikkpriser). Ny kilde `src-kassalapp`
      (`price`, `approved`; `allowedUse` opprinnelig `restricted`, hevet til `full` 2026-06-15 for det
      ikke-kommersielle prosjektet – se runde 3). Bygget i
      `@etisk-mat/public-data/kassalapp`: nøkkel-gated Bearer-klient, ren `productToPricePerKg`
      (vekt/volum/stykk → NOK/kg), `buildKassalappPriceEvidence` → `price`-EvidenceItem som mates rett
      inn i formelen. 12 tester (inkl. ende-til-ende). GJENSTÅR: (a) MANUELT/repo-eier: legg
      `kassal.app` i egress-allowlist + sett `KASSALAPP_API_TOKEN`; (b) bekreft produkt-feltnavn ved
      første live henting; (c) ingrediens→produkt-mapping i skala + committet prisliste; (d) vis «≈ X
      kr per porsjon» på oppskriftssidene med Kassalapp-attribusjon; (e) ev. SSB-indeks for å holde
      cachede priser ferske. Kommersiell lansering krever betalt Kassalapp-tilgang + ny allowedUse-vurdering.
  - [x] **Kassalapp LIVE + kuratert mapping (ADR 0078-oppfølging):** repo-eier la `kassal.app` i
        egress-allowlist + satte `KASSALAPP_API_TOKEN`; innhentingen er kjørt LIVE. Kuratert ingrediens→
        produkt-mapping (`ingredientMap.ts`) for 29 ingredienser + committet snapshot
        (`fixtures/kassalapp-price-selection.json`); oppskriftssidene viser «≈ X kr per porsjon», ingrediens-
        sidene kr/kg + «typisk X–Y» med Kassalapp-attribusjon. Punktene (a)–(d) er dermed dekket. **Lærdom:**
        tekstsøk rangerer pakkede varer øverst, så LØSE råvarer (frukt/grønt) MÅ EAN-/PLU-pinnes – et naivt
        «banan»-søk ga en smoothie (~4× for høyt); pinnet PLU-banan gir ~30 kr/kg. GJENSTÅR: (e) SSB-indeks
        for ferskhet + kvartalsvis re-kjøring av batch-runneren.
- [x] **Fagagent-/bevisinnsamlingssteget (ADR 0052 steg 9 / ADR 0057):** `canonicalized →
      evidence_gathered`. For ernæring (health) er kilden Matvaretabellen, som er STRUKTURERT, så
      beleggingen er DETERMINISTISK (ingen KI – sterkere garanti, ADR 0052 steg 10):
      `runGatherEvidenceStep` slår hver ingrediens opp mot godkjent ernæringsbevis og skriver en
      `RecipeEvidenceGatheringResult`-dekningsrapport til `data/pipeline/evidence/`. Ingen påstand
      uten kilde: udekkede ingredienser får tom evidens og rapporteres som hull (skjemaet håndhever
      covered⇒evidenceId). Deterministisk ProvenanceRun (`source_import`/`system`, ingen migrasjon).
      CLI: `submit --step evidence` (deterministisk, ingen svar-fil). KI-fagagenten `gatherEvidence`
      er reservert ustrukturerte miljø-/velferdskilder og aktiveres når kildeutdrag finnes.
      MANUELT/BESLUTNING (repo-eier): for at systemet skal «leve sitt eget liv» må ernæringskilden
      utvides (kontrollert Matvaretabellen-henting for flere matvarer) – ekstern tjeneste, derfor
      repo-eier-beslutning. Gjenstår ellers i vurderingshalvdelen: skåring, gate, forklaring,
      utstyr, skeptiker, publisering.
- [x] **Kanoniseringssteget i pipelinen (ADR 0052 steg 8 / ADR 0056):** `deduped → canonicalized`
      som ÉN batch-modellkjøring per oppskrift (`RecipeCanonicalizationResult` med merge-terskel
      per element, `recipe-canonicalization@0.1.0`, frakoblet workflow). Deterministiske låser:
      dekning (én avgjørelse per distinkt ingredientId), mål-lås (match_existing må peke på en
      kandidat-id), slug avledet av id, needs_review stopper kandidaten. Kanonisk korpus =
      Matvaretabellen + `data/pipeline/ingredients/`-utkast (eksempeldata bevisst utelatt);
      ferskhetssjekk som dedup. CLI: `submit --step canonicalize` (+ prompt auto-generert ved
      dedup-suksess og ved første forsøk for eldre kandidater). Gjenstår i vurderingshalvdelen:
      fagagent-steget (`canonicalized → evidence_gathered`), skåring, gate, forklaring, utstyr,
      skeptiker, publisering.
- [x] **Deterministisk import-provenance + delt kilderegister (ADR 0055):** etter første reelle
      Routine-import (lasagne, PR #146) der agenten gjettet provenance-felter feil (Codex-P2 om
      `retrievalMethod`, pluss `sourceType`/`reliabilityTier`-avvik): kilderegisteret flyttet til
      `packages/sources` (delt av web + worker), deterministisk ADR 0051-gate i `pipeline start`
      (avviser ikke-godkjente kilder før noe arbeid gjøres), og `source`/`createdAt`/`updatedAt`
      settes nå av pipelinen fra kandidaten + registeret – aldri av modellen (prompt
      `recipe-standardization@0.6.0` ber agenten utelate dem; sparer tokens og fjerner hele
      feilklassen). Regresjonstest for P2-tilfellet; lasagne-utkastets provenance korrigert.
- [x] **Routine-kjørbar import uten API-nøkkel (ADR 0053) + utstyrsregel R10:** repo-eier valgte
      bort Anthropic Console (krever min. 5 USD forhåndsbetaling) – Claude Code Routines på
      abonnementet er kjøreflaten, Console er senere oppgradering ved behov. Fil-håndtrykket:
      `pnpm pipeline start` skriver den eksakte versjonerte prompten til
      `data/pipeline/work/<id>/`, Routinen svarer med KUN JSON i svar-filen, og `pnpm pipeline
      submit` mater svaret gjennom det ordinære steget via en ekko-`ModelClient` – identisk
      validering, låser, statusmaskin og `ProvenanceRun` som med API-klienten (`modelRef`
      spores som `anthropic/claude-code-routine`). Steg-funksjonene trukket ut i
      `pipeline/steps.ts` (runImportPipeline komponerer dem; alle tester grønne), fil-baserte
      porter (`fileStores.ts`) over `data/pipeline/` (inbox/candidates/work/runs/rejected/
      recipes), CLI med start/submit/status og retry-på-valideringsfeil (status står urørt).
      Runbook med ferdig Routine-instruks: `docs/runbooks/routine-oppskriftsimport.md`.
      R10 (repo-eier-tillegg) i `guided-step-generation@0.3.0`: implisitt utstyr utledes fra
      handlingene (kutting → kniv+skjærefjøl, avhelling av kokevann → dørslag, veiing →
      kjøkkenvekt osv.). MANUELT (repo-eier): opprett Routinen på claude.ai/code/routines med
      prompten fra runbooken, og legg første innboks-element i `data/pipeline/inbox/`.
- [x] **Orkestratorens import-halvdel (`runImportPipeline`, ADR 0052):** lagringsuavhengig
      statusmaskin-kjøring i `apps/worker/src/pipeline/` (samme mønster som Matvaretabellen-
      importen): fetched → forfilter (fingeravtrykk mot arkiv+korpus via injiserte porter) →
      ekstraksjon → standardisering (som nå også fyller parser-feltene – prompt v0.4.0, så
      standardized→parsed skjer uten egen modellkjøring i v1) → semantisk dedup (unique/duplicate/
      needs_review). `canTransitionCandidate` håndheves ved hver overgang; feilede/ugyldige steg
      stopper kandidaten i gjeldende status med `lastError` (aldri delvis fremdrift); forkastninger
      arkiveres med grunn/duplikat-referanse. Porter: CandidateStore/RejectedCandidateStore/Corpus
      (in-memory i test, Supabase i neste byggesteg). 6 integrasjonstester med stub-modell per
      prompt-nøkkel. Gjenstår: vurderingshalvdelen (kanonisering → fag → skåring → gate →
      forklaring → utstyr → skeptiker → publisering), Supabase-migrasjoner + stores, crawler.
- [x] **Utstyrsreglene R1–R9 i guided-step-generation (ADR 0052 steg 13):** beholder-regelsettet
      fra ADR 0052 (egen beholder per tilsetningstrinn, samtidig-tilsatt kan deles, tørt/vått
      aldri sammen uten eksplisitt blanding, krydder kun med krydder, væsker kun med væsker,
      komplett utstyrsliste + utstyrsreferanser i trinnene, standard kjøkkenutstyr) kodet
      eksplisitt inn i prompten som R1–R9 med instruks om å gruppere beholdere etter
      tilsetningstrinn og navngi dem konsekvent. Versjon bumpet til
      `guided-step-generation@0.2.0`. Prompt-sporet i ADR 0052 er dermed KOMPLETT; neste er
      orkestratoren med migrasjoner.
- [x] **Fagagent-laget (ADR 0052 steg 9):** lett agent-output-skjema `GatheredEvidence`
      (kildebundne påstander med value/valueUnit/valueBasis/confidence + coverageSummary;
      orkestratoren – deterministisk kode – beriker senere til fulle `EvidenceItem` før lagring),
      `evidence-gathering@0.3.0` med fagrolle-veiledning per dimensjon (ernæring per_100g-enheter,
      miljø per_kg-LCA + biodiversity_risk, dyrevelferd wq_* med konservative krav) og kildeutdrag
      i prompten (agenten henter aldri selv), og frakoblet `gatherEvidence`-workflow med
      dimensjons-, subjekt- og kildelåser (avvik → needs_review). Testet. Gjenstår i prompt-sporet:
      utstyrsregler R1–R9.
- [x] **Dedup-steget (ADR 0052 steg 3+7):** deterministiske fingeravtrykk-nøkler i domenet
      (`normalizeSourceUrlKey` – samme kildeside → forkast i forfilteret; `normalizeTitleKey` – til
      henting av sammenligningskandidater, forkaster ikke alene), beslutningsskjema
      `RecipeDedupDecision` (unique/duplicate/needs_review; duplicate krever duplicateOfRecipeId),
      prompt `recipe-dedup@0.1.0` (LAV terskel for å forkaste nesten-duplikater – repo-eier-policy)
      og frakoblet workflow `dedupRecipe` med referanse-lås (duplicateOfRecipeId må være en av de
      oppgitte kandidatene – modell-oppfunnede id-er gir needs_review). Testet. Gjenstår i
      prompt-sporet: fagagent-instanser, utstyrsregler R1–R9.
- [x] **Ekstraksjon/standardisering-splitt + stilguide (ADR 0052 steg 4–5):** nytt domeneskjema
      `ExtractedRecipe` (kilde-tro fakta på kildespråket: tittel, ingredienslinjer, trinn, tider,
      porsjoner, kategori, kilde-URL – aldri prosa, jf. ADR 0051), ny prompt
      `recipe-extraction@0.1.0` (med eksplisitt «ingen komplett oppskrift funnet»-konvensjon) og
      frakoblet workflow `extractRecipe` i worker (runType `recipe_import`, stub-testet).
      Stilguiden innført som versjonert regelsett `RECIPE_STYLE_RULES` (`packages/prompts/src/
      styleGuide.ts`, forklart i `docs/product/stilguide-oppskrifter.md`) og bakt inn i
      `recipe-standardization@0.3.0` (bump fra 0.2.0; tar nå typisk ExtractedRecipe-JSON som
      inndata). Gjenstår i prompt-sporet: `recipe-dedup`, fagagent-instanser, utstyrsregler R1–R9.
- [x] **Pipeline-domenemodeller (ADR 0052, første byggesteg):** `RecipeCandidate` med
      status-vokabular og eksplisitt statusmaskin (`RECIPE_CANDIDATE_TRANSITIONS`,
      `canTransitionCandidate`, `isTerminalCandidateStatus`; lineær løype + forkastningsgrener +
      needs_review-utfall + oppdaterings-re-inntak published→evidence_gathered),
      `RejectedCandidate`-arkivmodellen (fingeravtrykk-oppslag; formulaVersion+ethicsScore påkrevd
      ved etikk-forkastning, duplicateOfRecipeId ved semantisk duplikat), forkastningsterskelen
      `MIN_ETHICS_SCORE` (10/100) + `shouldRejectForEthics`, og parser-feltene
      `form`/`condition`/`isGarnish` på `RecipeIngredient` (valgfrie/additive; persistens-kolonner
      kommer med pipeline-migrasjonene). Testet. Gjenstår: migrasjoner + repositoryer, nye
      prompter, orkestrator.
- [x] **Agentpipeline-design vedtatt + kildepolicy-forslag (ADR 0051/0052):** repo-eiers rolleskisse
      (crawler → dedup → ekstraksjon → standardisering → parsing → kanonisering → fagagenter →
      skåring → forkastning → forklaring → utstyr → kontroll/publisering → oppdatering) revidert og
      vedtatt som statusmaskin i ADR 0052: hvert steg er eneste eier av sin statusovergang, én
      `ProvenanceRun` per steg, KI kun der det trengs skjønn (skåring, forkastningsterskel,
      publisering og crawling er deterministisk kode), beholder-regelsett R1–R9 for utstyrsagenten,
      og opptrappingsplan til 100 % automatikk (manuell publisering i fase A). ADR 0051 ble
      VEDTATT av repo-eier samme dag: crawling kun fra domener godkjent i kilderegisteret med
      `approved` + `allowedUse: full` + `recipe`-dimensjon (Codex-P2: full-kravet speiler
      bevis-gaten); robots/vilkår/databasevern-regler, attribusjon, advokatsjekk før stor skala.
      CLAUDE.md presisert og `docs/source-policy/recipe-crawling-policy.md` opprettet. Byggeplan:
      se «Agentpipeline (ADR 0052)» under Neste anbefalte oppgaver.
- [x] **Anthropic-adapter for agent-laget (ADR 0050):** repo-eier valgte Anthropic som
      modellleverandør med `claude-opus-4-8` som standardmodell. Tynn adapter
      `createAnthropicModelClient` i `apps/worker` (offisiell SDK, adaptiv tenking, maks 16k
      output-tokens, fence-normalisering; refusal/avkuttet/tomt svar kastes → `failed`-kjøring;
      nøkkel kun fra env, logges aldri; `ANTHROPIC_MODEL` overstyrer). Røyktest `pnpm agent:smoke`
      (dry-run som standard) + manuell workflow `agent-smoke.yml` (confirm_spend=JA, preflight,
      Step Summary; `needs_review` = grønn tilkobling). Tester med injisert transport – ingen
      nettverkskall eller nøkkel i CI; `packages/agents` forblir leverandør-frakoblet.
      UTSATT (repo-eier 2026-06-12): Console/API-nøkkel droppes inntil videre (min. 5 USD
      forhåndsbetaling) – Routines er kjøreflaten (ADR 0053); adapteren ligger sovende og
      aktiveres ved å legge inn `ANTHROPIC_API_KEY` når/hvis behovet kommer. Gjenstår da:
      røyktest-workflowen, structured outputs, retry-/kritikk-policy + confidence-rubrikk,
      Inngest-trigger.
- [x] **Auth: endre passord + live passord-match-tilbakemelding:** innlogget bruker kan endre
      passord på /konto (nåværende passord verifiseres via re-autentisering, to nye felt). Delt
      `PasswordMatchFields` gir levende «Passordene er like / ikke like»-tilbakemelding i endre
      passord, «glemt passord»-skjemaet (/auth/reset) og registreringen. Server-siden validerer
      likhet på nytt.
- [x] **Auth-forbedringer: bekreft passord + glemt passord (ADR 0047-tillegg):** registrering ber
      om passordet to ganger (server-validert, «Passordene er ikke like»); «Glemt passord?» på
      innloggingsfanen sender recovery-lenke via resetPasswordForEmail (nøytralt svar – ingen
      e-post-enumerering) til /auth/reset, der brukeren setter nytt passord (updateUser).
      Recovery-lenken bør gå via token_hash-flyten (/auth/confirm, type=recovery) som virker på
      tvers av enheter; PKCE-kodeflyten (/auth/callback) er fallback for standardmalen og krever
      samme nettleser. `next`-redirects er herdet (kun relative stier). MANUELT (Supabase):
      (1) sett «Reset password»-e-postmalen til
      `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/auth/reset`,
      (2) legg `https://www.etiskmat.no/auth/*` i redirect-allowlisten (Authentication → URL
      Configuration).
- [x] **Favoritter (hjerte) for innloggede:** favorittknapp på oppskrifts- og ingredienssidene
      (vises kun innlogget) via SupabaseFavoriteRepository med auth-klient (RLS: egne rader);
      subjekt-id-er kanoniseres som i seeden (eksempelingrediens → Matvaretabellen-motpart, ADR
      0049) så de peker på samme rader som resten av appen. «Mine favoritter» på /konto med lenker
      og fjern-knapp. Ett hjerteikon i UI-settet.
- [x] **Vurderings-UI (stjerner) på oppskriftssidene:** /recipes/[slug] viser nå EKTE
      brukerstatistikk fra user_ratings (service-role-lesing; aggregat er offentlig) og lar
      innloggede avgi/endre sin stemme 1–5 via server-handlingen rateRecipe (auth-klient; RLS
      auth.uid()=user_id sikrer egen rad; én stemme per bruker, ny erstatter gammel). Uinnloggede
      får «logg inn for å vurdere». Uten Supabase-nøkler degraderer siden til eksempelvisningen
      (tydelig merket). Forsidekortene viser fortsatt eksempel-stemmer (følges opp).
- [x] **Eksempeloppskrifter: dev-seed + delt datapakke (ADR 0049):** ny pakke
      `@etisk-mat/example-data` (de 3 eksempeloppskriftene + 5 eksempelingrediensene, delt av web og
      seed); guarded dev-seed (`pnpm seed:example-recipes`, workflow
      `seed-example-recipes-dev.yml`, runbook) som skriver dem til dev-Supabase med deterministiske
      UUIDv5-id-er (delt namespace med Matvaretabellen-seeden; `createFixtureIdToUuidMapper`
      eksportert for app-oppslag). FK-grunnlag for vurderinger/favoritter. Integrasjonstestet mot
      ephemeral Postgres i CI. Gjenstår: vurderings-UI (stjerner) og favoritter i web.
- [x] **Brukerpreferanser: automatisk lagring (ADR 0048, revidert):** ingen lagre-knapp/egen
      preferanseside. Pantry/ingredienspreferanser auto-lagres på «Hva kan jeg lage», filtre på
      «Oppskrifter» (med «Husk mine preferanser»-bryter). Innlogget → Supabase (på tvers av enheter);
      ellers localStorage. Felles hook usePreferences. /konto ryddet for preferanser.
- [x] **Brukerpreferanser: skjema + lagret pantry (ADR 0048):** UserPreferences.pantryIngredientIds
      (ny kolonne); /konto-preferanseskjema (pantry, utelat kategorier, erstatt kjøtt/fisk, standard
      filtre) lagret per bruker via auth-klient/RLS; /hva-kan-jeg-lage forhåndsvelger lagret pantry.
      Auth-callback (/auth/callback, /auth/confirm) + kontosletting fra ADR 0047-tillegget.
- [x] **Supabase Auth: server-side innlogging (ADR 0047):** @supabase/ssr med cookie-økt; /konto
      (innlogging/registrering/utlogging, norsk klartekst, degraderer pent uten nøkler); middleware
      for token-fornyelse; per-bruker-RLS (auth.uid()=user_id, betinget så plain-Postgres-CI går).
      Krever i kjøretidsmiljøet: SUPABASE_URL + SUPABASE_ANON_KEY (ny secret; service_role brukes
      aldri i brukerflyt). Gjenstår: koble favoritter/vurderinger/preferanser til innlogget bruker i
      UI + mate preferanser inn i filtre/«hva kan jeg lage».
- [x] **Innlogget brukerlag: migrasjoner + repository (ADR 0046):** tabeller user_preferences (én rad
      per bruker) + favorites (UNIQUE(user_id,kind,subject_id)) med RLS + verify-sjekker;
      SupabaseUserPreferencesRepository (getForUser/saveForUser) + SupabaseFavoriteRepository
      (save/listForUser/delete). UserProfile trenger ingen egen tabell (Supabase auth.users). Gjenstår:
      auth-tilkobling + per-bruker-RLS (auth.uid()) + UI (krever Supabase-nøkler).
- [x] **Innlogget brukerlag: domenemodeller (ADR 0046):** UserProfile (kun id + e-post, ingen
      PII), RecipeFilterPreferences (standard oppskriftsfiltre), UserPreferences (filtre +
      ingrediens-preferanser), Favorite (oppskrift/ingrediens). Gjenstår: migrasjoner + repository
      (persistens) og auth-tilkobling + UI (krever Supabase-nøkler).
- [x] **Brukerfunksjon: «hva kan jeg lage» + ingrediens-preferanser (ADR 0045):** domenemodell
      IngredientPreferences (utelat/erstatt, personvernsvennlig) + ren matchRecipesByPantry (rangerer
      oppskrifter etter dekning, med substitusjoner/utelatelser) + web-side /hva-kan-jeg-lage. Ingen
      auth-avhengighet. Gjenstår (krever Supabase Auth): innlogging, per-bruker-persistens av
      preferanser/favoritter/vurderinger + mate dem inn i matching/filtre.
- [x] **Miljø: «biodiversitet og avskoging» tent som DeDuCE-risikoflagg (ADR 0044):** ny enhet
      biodiversity_risk (direkte [0,100], ikke per-kg) + rubrikk deforestation-risk@0.1.0 (vare→risiko
      fra DeDuCEs rangering). Seks av sju miljø-delskårer nå tent (kun norsk logistikk gjenstår).
      Tydelig merket risikoflagg, lav confidence, kalibrerbart. AGRIBALYSE er per-kg-ryggrad; P&N/DeDuCE
      er referanse-/per-indikatorkilder.
- [x] **Brukervurderinger: persistensfundament (ADR 0043):** tabell user_ratings (UNIQUE(user_id,
      recipe_id) håndhever én stemme per bruker per oppskrift) + RLS + verify-sjekk;
      SupabaseUserRatingRepository (validerer mot UserRating, upsert=avgi/erstatt stemme,
      listForRecipe/statsForRecipe/aggregateForRecipe). Gjenstår (når Supabase Auth kobles på):
      per-bruker-RLS (auth.uid()=user_id), innlogging/auth-UI og stemme-handling i web.
- [x] **Miljø: «pesticid- og økotoksisk belastning» tent (ADR 0042):** ny enhet ctue_ecotox;
      delskåren beregnes fra AGRIBALYSE v3.2 ferskvanns-økotoksisitet (CTUe/kg), log-avbildning.
      Mattilsynet-rester forkastet for denne delskåren (måler mattrygghet, ikke miljø-økotoks).
      Verifiserte AGRIBALYSE-tall importert. Fem av sju miljø-delskårer nå tent. Gjenstår:
      biodiversitet/avskoging (DeDuCE per-tonn), norsk logistikk.
- [x] **Landdyr-velferd: verpehøne/egg fra Animalia (ADR 0041):** Animalia «Kjøttets tilstand»
      godkjent som animal_welfare-kilde (åtte godkjente kilder totalt). Ny rubrikk
      welfare-rubric-hen@0.1.0 avbilder norske velferdsfakta (bur-forbud 2012, DVP verpehøns,
      fjørfehelse) til wq_*; egg får reell, kildebelagt velferdsskår (mater etikk). Konservativ/
      kvalitativt forankret (Animalia beregner ikke verpehøne-dødelighet). Gjenstår: storfe/gris/
      fjørfe-rubrikker når slike ingredienser legges inn; hannkyllingdestruksjon i etikklaget.
- [x] **Miljø: knapphetsvektet vann (ADR 0040):** ny enhet l_water_scarcity; vann-delskåren
      foretrekker P&N stress-weighted water over rå-volum-proxyen (proxy-forbehold vises bare ved
      fallback). Verifiserte P&N-tall importert. Gjenstår: biodiversitet/avskoging (DeDuCE), pesticider,
      norsk logistikk.
- [x] **Miljø: «eutrofiering og forsuring»-delskåren tent (ADR 0039):** nye bevisenheter g_so2e
      (forsuring) + g_po4e (eutrofiering) per kg; delskåren beregnes nå som snitt av to log-avbildninger
      (foreløpig/kalibrerbar), innenfor environment@1.0.0 (planlagt aktivering, ingen versjonsbump).
      Verifiserte P&N-tall importert for demo-/eksempelingrediensene → miljøboksen lyser opp i appen.
      Gjenstår: knapphetsvektet vann (P&N stress-weighted), biodiversitet/avskoging (DeDuCE),
      pesticider, norsk logistikk.
- [x] **Kildegodkjenning runde 2 (ChatGPT-research + repo-eier-beslutning):** sju åpne, kommersielt
      trygge kilder godkjent (`approved + full`, dimensjons-avgrenset): + AGRIBALYSE/DeDuCE (miljø),
      Fineli (næring), NNR 2023-bakgrunnsartikler (metodikk) – i tillegg til Matvaretabellen/P&N/
      Veterinærinstituttet fra runde 1. Ikke-kommersielle kilder (GBD/IHME, PhyFoodComp) registrert
      som `restricted` (kun metode-/valideringsreferanse, ikke innebygd data – appen kan bli
      kommersiell). BarentsWatch/Open Food Facts/Mattilsynet-pesticid som `candidate` (lisens/endepunkt
      gjenstår). Gjenstår: manuell, kildebelagt import per dimensjon; bekrefte candidate-lisensene.
- [x] **Kildegodkjenning: miljø + dyrevelferd (repo-eier-beslutning):** Poore & Nemecek 2018
      godkjent for `environment` (fagfellevurdert, åpent; faktatall med kildehenvisning) og
      Veterinærinstituttets Fiskehelserapport for `animal_welfare` (publisert rapport, sporbar
      sitering) – begge `approved + full`, dimensjons-avgrenset, med review-dokumenter. Mattilsynets
      åpne API-er er klarert i prinsippet, men står som `candidate` til konkret endepunkt/lisens er
      bekreftet (betalte API-er utsatt). Ingen live henting i v1. Gjenstår: manuell, kildebelagt
      import av LCA-/velferdstall (egne `EvidenceItem` per `sourceRecordId`) – da lyser miljø-/
      velferdsskårene opp i appen.
- [x] **Kildegodkjenning runde 3 (repo-eier-beslutning 2026-06-15):** fire kilder hevet til
      `approved + full`, dimensjons-avgrenset, med review-dokumenter. (a) Helsedirektoratet/
      Miljødirektoratet «Gode valg for klima og miljø» (`environment`, NLOD); (b) **Mattilsynet – åpne
      data + dyrevelferd** (`animal_welfare`, NLOD) – den gamle frittstående «Mattilsynet – Dyrevelferd»-
      oppføringen er slått sammen inn i `src-mattilsynet-opendata`; (c) **Kassalapp** (`price`) hevet fra
      `restricted` til `full`; (d) **GBD/IHME Dietary Risk Exposure Estimates 1990–2021**
      (`scoring_methodology`) fra `restricted`/`reference_only` til `full`. Kassalapp og GBD/IHME har
      IKKE-kommersielle lisenser: `full` gjelder fordi repo-eier behandler prosjektet som
      ikke-kommersielt og MÅ revurderes før en evt. kommersialisering (PhyFoodComp forblir `restricted`).
      Ingen live henting i v1. Gjenstår: manuell, kildebelagt import per dimensjon.
- [ ] **Mattilsynet API-/open-data: hard gate-håndheving når API-et tas i bruk (besluttet 2026-06-16):**
      I dag er Mattilsynet én sammenslått `approved + full`-kilde for `animal_welfare` med
      `retrievalMethodsAllowed: ["manual"]` – en DOKUMENTERT disiplin, ikke en teknisk sperre (gaten
      leser ikke retrieval-metode). NÅR API-et faktisk skal tas i bruk: skill API-/open-data-delen ut
      som EGEN `candidate`-kilde (da hard-blokkerer publiserbarhetsgaten uverifiserte API-data),
      bekreft endepunktets lisens ved kontrollert prøvehenting, og sett den til `approved + full` med
      egen protokoll. Se `docs/source-policy/reviews/mattilsynet.md` («Planlagt håndheving»).
- [x] **Pensjonert placeholder-/heuristikk-stakken i scoring:** fjernet `scoreRecipe`,
      `environment/welfare/ethics`-placeholderne, `health@0.2.0`, `health-recipe@0.2.1`,
      `makeExampleScore` og `EXAMPLE_COMPUTED_AT` (død kode etter web-migreringen). Dokumentasjonen
      for de pensjonerte versjonene står som historikk i `docs/scoring/`. README omskrevet til
      1.0.0-API-et.
- [x] **Web migrert til `recipeScoresV1`:** oppskriftsvisningen bruker nå den godkjente metodikken
      i stedet for placeholder-`scoreRecipe`. Demo-oppskriften får reell helseskår fra
      Matvaretabellen-bevisene; eksempeloppskrifter uten bevis viser ærlig «ikke vurdert».
      Seed-test låser at rettens helseskår beregnes (health-recipe@1.0.0, confidence > 0) og at
      miljø er ærlig null uten bevis. Gjenstår: fjerne placeholder-`scoreRecipe`/gamle heuristikker
      når ingenting bruker dem.
- [x] **Oppskriftsskårer `*-recipe@1.0.0` (forslag 05 godkjent):** `recipeScoresV1` beregner
      rettens helse (næringsprofil per 100 g), miljø (massevektet intensitet, konservative
      scenarioer), dyrevelferd (massevektet over animalske ingredienser) og etikk (vedtatt
      geometri/caps) fra underliggende data – aldri naivt snitt. Vedtatt: per 100 g som grunnlag,
      rå råvarer + tilberedningsforbehold, ingen retter holdes tilbake (manglende data
      signaliseres). Delskår-avbildningene deles bokstavelig med ingrediensnivået. Kritiske
      velferdsflagg → `ethicsVetoes` (gate-kontrakten). Se ADR 0037 og
      `docs/scoring/recipe-aggregation-1.0.0.md`. Gjenstår: migrere web-appens oppskriftsvisning,
      tilberedningskorreksjon, spiselig andel, prisskår på rett-nivå.
- [x] **Etisk veto koblet inn i publiserings-gaten:** `assessRecipePublishability` tar valgfritt
      `ethicsVetoes` (fra `ethicsScoreV1`); veto blokkerer `publishable` med «ETISK VETO»-caveats
      til manuell vurdering. Bakoverkompatibelt (utelatt/tomt felt endrer ingenting).
- [x] **`health@1.0.0` i bruk på ingrediensdetaljsiden:** live-detaljlaget bygger validerte
      `EvidenceItem` (rader + kilde-snapshots) og beregner helseskåren server-side; siden viser
      skår, konfidens, delskårer (med vekt og manglende-data-merking) og forbehold. Bevis uten
      oppløselig kilde-snapshot brukes ikke (provenance-krav); ingrediens uten helsebevis viser
      «ikke vurdert» i stedet for gulv-skår.
- [~] **Brukervurderinger – domenefundament (`UserRating`):** datakontrakt for én stemme per bruker
      (1–5 stjerner) + aggregeringsregler som håndhever de vedtatte kravene: `upsertUserRating`
      (ny erstatter brukerens gamle), `dedupeUserRatings` (én stemme per bruker, nyeste vinner),
      `aggregateUserRatings`/`userRatingStats` (histogram + snitt/antall). Testet. Gjenstår (krever
      database + auth, bevisst ikke i v1): persistens, innloggingskrav (kun registrerte kan rate),
      API/handling for å avgi/endre stemme, og å vise ekte statistikk i appen.
- [x] **Nytelse/hedonisme fjernet som skåringsdimensjon (ADR 0036):** repo-eiers beslutning – smak
      er subjektivt og skal dekkes av brukervurderinger, ikke en beregnet skår. Fjernet fra domenet
      (`ScoreDimension`), skåringspakken, UI, web-tekster og DB-constraintene. Fremtidig
      brukervurderingsfunksjon (krever database + auth, bevisst ikke i v1) har vedtatte krav: kun
      registrerte brukere kan rate, én vurdering per bruker per oppskrift (ny erstatter gammel),
      og vurderinger vises som brukerstatistikk – ikke som plattformskår.
- [x] **Dyrevelferdsskår `welfare@1.0.0` + etikkskår `ethics@1.0.0` (ingrediensnivå):** godkjent
      Welfare Quality-modell (15/20/30/20/15) med `not_applicable` for planter, streng lav-antakelse
      for fisk ved manglende data, konservative observasjoner og kritiske velferdsflagg; fem nye
      `wq_*`-bevisenheter i domenet. Etikk = vektet geometrisk middel med repo-eiers eksponenter
      (helse 0.30 / miljø 0.35 / dyrevelferd 0.35; 0.50/0.50 uten velferd), cap-regler
      (velferd < 20 → 25; miljø < 15 → 30) og etisk veto-markør fra velferdsflagg. Se ADR 0034/0035,
      `docs/scoring/welfare-1.0.0.md` og `docs/scoring/ethics-1.0.0.md`. Gjenstår: norske
      arts-/systemdata som bevis, fiskeindikatorer (dødelighet/avlusing), villfanget-indikatorer,
      veto inn i publiserings-gaten, oppskriftsaggregering for velferd/etikk.
- [x] **Miljøskår `environment@1.0.0` (ingrediensnivå):** godkjent sjudelt modell (Klima 25,
      Areal 15, Biodiversitet 20, Vann 10, Eutrofiering 10, Pesticider 10, Norsk logistikk 10),
      implementert som `environmentScoreV1` med scenariohåndtering (konservativt estimat, spenn i
      forklaring, samsvar i confidence). Tre delskårer har data i dag; fire er stubbet. Se ADR 0033
      og `docs/scoring/environment-1.0.0.md`. Gjenstår: bevistyper for biodiversitet/eutrofiering/
      pesticider/logistikk, knapphetsvektet vann, kalibrering av log-avbildninger, migrering av
      placeholder-forbrukere.
- [x] **Helseskår `health@1.0.0` (ingrediensnivå):** godkjent femdelt modell (Næringstetthet 30,
      Uheldig belastning 25, Matrise/prosessering 15, Biotilgjengelighet 10, Utfallsdata 20),
      implementert som `healthScoreV1` med re-normalisering over tilgjengelige delskårer og
      dekningsbasert confidence. To delskårer har data i dag; tre er stubbet til egne bevistyper
      innføres. Ikke-brytende (0.2.0 + oppskriftsaggregering urørt). Se ADR 0032 og
      `docs/scoring/health-1.0.0.md`. Gjenstår: migrere `health-recipe` til 1.0.0; egne bevistyper +
      avbildning for de tre øvrige delskårene; implementere miljø/dyrevelferd/etikk etter godkjenning.
- [x] **Helseskår `health@0.1.0` (ingrediensnivå):** første versjonerte, FORELØPIG HEURISTISKE
      health-formel fra strukturerte `EvidenceItem`-tall (fiber/protein/salt per 100 g), med
      forklaring (brukte/manglende variabler) og dekningsbasert confidence. Ikke validert; ingen
      DB-/Supabase-/oppskriftsaggregering. Se ADR-fri dokumentasjon i `docs/scoring/health-0.1.0.md`.
- [x] **Oppskrifts-helseskår `health-recipe@0.1.0`:** massevektet aggregering av ingrediensenes
      `health@0.1.0` via masselaget, med delvis-dekning (uløste linjer listet) + dekningsbasert
      confidence og baseline ved ingen dekning. Heuristisk, ikke validert; ingen DB-/lagring.
      Se `docs/scoring/health-recipe-0.1.0.md`.
- [x] **Health 0.2.0 (sukker + mettet fett):** utvidet `EvidenceValueUnit` med `g_sugar`/
      `g_saturated_fat` + migrasjon som oppdaterer `evidence_items.value_unit`-CHECK (verifisert i
      migrasjons-CI). Bumpet `health@0.2.0`/`health-recipe@0.2.0` med de to negative variablene
      (5 forventede variabler). Heuristisk, ikke validert. Se `docs/scoring/health-0.2.0.md`.
- [x] **Per-porsjon-massekontekst (`health-recipe@0.2.1`):** `estimateServingMassGrams` + caveats
      (total beregnet masse, estimert porsjonsmasse = total/`servings`, massedekning, uløste linjer).
      Forklarende metadata i `explanation`, IKKE skårbasis; `value`/`confidence`/`basis` uendret.
      `formulaVersion` bumpet 0.2.0→0.2.1 fordi `Score`-payloaden (forklaringen) endret seg.
- [x] **ADR 0021 – per-porsjon-semantikk:** designnotat som avklarer hvorfor `per_100g` og
      `per_serving` ikke er utskiftbare, hvorfor `value` ikke kan kopieres mellom basiser, og krav
      til en framtidig per-porsjon-skår. Beslutning: behold dagens forklarende modell inntil
      terskler/validering finnes. Kun dokumentasjon.
- [x] **Per-porsjon-næringsmengder (faktabasert):** `estimateRecipeNutrientsPerServing` summerer
      gram per porsjon (fiber/protein/salt/sukker/mettet fett) fra masselaget + `EvidenceItem` per
      100 g, delt på `servings`. Ingen Score/normalisering (ADR 0021 strategi C); kaster ikke ved
      manglende masse/bevis (delsum + caveats).
- [x] **Attributt-provenance for skåring (plan, ADR 0022):** designnotat som avklarer hvilke
      faktatall (`densityGramPerMl`, `gramPerPiece`, næringsverdier fra `EvidenceItem`) som trenger
      `AttributeProvenance` før publisering, skillet intern/publiserbar/visning, foreslått policy, og
      en senere publiseringsgate/dekningshjelper. Skåringsfunksjoner forblir provenance-agnostiske.
      Kun dokumentasjon; ingen kode-/DB-/domeneendring.
- [x] **Provenance-dekningshjelper for masse (`assessMassProvenanceCoverage`, ADR 0022):** ren,
      forklarbar sjekk (kaster ikke) som vurderer om hvert masse-faktatall
      (`densityGramPerMl`/`gramPerPiece`/eksplisitt `stk`-`canonicalQuantity`) har **både** verdi OG
      en `AttributeProvenance`-post, og utleder `publishable`. Dekker de tre `stk`-veiene (gramPerPiece,
      eksplisitt `g`, eksplisitt `ml` + tetthet). Ingen håndheving i skåringsfunksjonene;
      confidence-terskel + nærings-/kildedekning er senere utvidelser.
- [x] **Value-konsistens i masse-dekningshjelperen (ADR 0022):** når en `AttributeProvenance` selv
      bærer en `value`, må den stemme med entitetsverdien (innenfor toleranse) for at faktatallet
      regnes som dekket; ellers udekket. Lukker «provenance sier X, entitet sier Y»-gapet.
- [x] **Kildegodkjenning for bevis (`assessEvidenceSourceApproval`, ADR 0022):** ren sjekk som gater
      at hvert `EvidenceItem` er underbygget av en godkjent kilde for dimensjonen (`sourceRecordId` →
      `SourceRecord` med `approvalStatus = approved`, `allowedUse = full`, `requiredDimension` i
      `allowedForDimensions`), med `publishable` + årsaker per bevis. Komplement til massehjelperen.
- [x] **Samlet provenance-/kildegate (`assessRecipePublishability`, ADR 0022):** komponerer masse-
      dekning + kildegodkjenning til ett `publishable`-svar for en oppskrift (delresultater + samlede
      caveats). Ren sjekk; livssyklusporten (`status`/`isExampleData`) er fortsatt separat.
- [x] **Gate validerer kildene bak masse-provenance (Codex P2 på #33 + #34):** en masse-`AttributeProvenance`
      regnes bare som dekkende hvis minst én kilde bak den er publiserbar (`approved` + `allowedUse =
      full`). `sourceIds` tolkes som kilde-snapshot-id-er (→ `SourceMetadata` via `sourceMetadataById`
      → `sourceRecordId`), `evidenceIds` → `EvidenceItem` → `source.sourceRecordId`. Lukker både
      falsk-positiv (#33: ubelagt kilde passerte) og falsk-negativ (#34: snapshot-id-er ble feilaktig
      slått opp som record-id-er). Dimensjon sjekkes ikke for masse-faktatall (ingen ren `SourceDimension`).
- [x] **Faktabaserte per-porsjon-miljømengder (`estimateRecipeEnvironmentPerServing`):** massevektet
      summering av `kg_co2e`/`l_water`/`m2_land` per porsjon fra `EvidenceItem` (`dimension:
      "environment"`, `per_100g`+`per_kg`), via masselaget. Speiler næringsfunksjonen; ingen
      normalisert miljøskår, ingen terskler. Kaster ikke (delsummer + caveats ved manglende masse/bevis).
- [x] **Delt masse-byggestein (`resolveRecipeMassLines`):** trakk ut den felles masseoppløsningen
      (løste/uløste linjer + aggregater) fra `estimateRecipeNutrientsPerServing`/
      `estimateRecipeEnvironmentPerServing` til én funksjon i `mass.ts`. Ren refaktor, oppførsel
      uendret (eksisterende tester grønne); gjør framtidige dimensjons-aggregeringer trivielle.
- [x] **Faktabasert per-porsjon-kostnad (`estimateRecipePricePerServing`):** massevektet summering av
      NOK per porsjon fra `EvidenceItem` (`dimension: "price"`, `valueUnit: "nok"`, `per_100g`+`per_kg`),
      via `resolveRecipeMassLines`. Faktabasert, ingen normalisert prisskår. Kun masse-baserte priser
      (per-stk/absolutt hoppes over). Kaster ikke (delsummer + caveats).
- [x] **Integrasjonstest av masselag + provenance-gate på eksempeldata:** kjører `resolveRecipeMassLines`
      og `assessMassProvenanceCoverage` på de faktiske seed-oppskriftene (ingen oppdiktede tall):
      verifiserer at masse beregnes (g direkte + ts/ss→ml via tetthet), og at eksempeldata korrekt IKKE
      er publiserbar (tetthet uten `AttributeProvenance`). Demonstrerer at gaten blokkerer ubelagt data.
- [x] **Utvidet næringspanel (`estimateRecipeNutrientsPerServing`):** la til de supplerende gram-makroene
      `g_fat` og `g_carbohydrate` i tillegg til de fem `health@0.2.0`-kjernevariablene, for et mer
      komplett per-porsjon-næringspanel. Kjernesettet avgjør fortsatt `complete`; de supplerende
      rapporteres når bevis finnes, men endrer ikke `complete`/caveats for eksisterende input (Codex
      P2 på #40). Faktabasert.
- [x] **Energi per porsjon (`estimateRecipeNutrientsPerServing`):** summerer `kcal`/`kJ` per porsjon i
      et eget felt `energyPerServing` (ikke gram), massevektet fra per-100g-bevis. Påvirker ikke
      `complete` (separat fra kjernenæringsstoffene). Fullfører det faktabaserte næringspanelet.
- [x] **Kildevurderingsflyt (candidate/restricted/rejected):** praktisk vurderingspolicy
      (`docs/source-policy/source-approval-policy.md`), admin/dev-side **`/admin/sources`** med
      fixture-kilder (reelle kandidatkilder + tydelig merkede TEST ONLY-fixtures; **INGEN reell kilde
      `approved`**), et admin-lags `SourceAssessment` (reviewer/review-dato/neste revurdering/caveats/
      confidence/geografi/lisensnotater – holdt utenfor domenet), og tester som viser at
      candidate/restricted/rejected ikke blir publiserbare mens en test-only approved-fixture passerer
      gaten. Ingen domeneendring, ingen DB/live-import/crawling.
- [x] **Kildevurderingsdossier for Matvaretabellen:** `docs/source-policy/reviews/matvaretabellen.md`
      – beslutningsgrunnlag (ikke godkjenning) for `nutrition`: identitet, teknisk/faglig egnethet,
      åpne lisens-/bruksrettsspørsmål, foreslått `allowedUse`, caveats og en sjekkliste før approval.
      Fixturen lenker til dossieret og forblir `candidate` (ingen import, ingen API-kall).
- [x] **Matvaretabellen menneskelig godkjent for `nutrition`:** repo-eier vurderte API-teksten
      (mellomlagring tillatt, kildeangivelse forventes, årlige oppdateringer, `foods`-endepunkt) som
      tilstrekkelig → fixturen satt til `approved` + `allowedUse: full`, kun `nutrition`. Dossieret er
      gjort om til en beslutningsprotokoll. Gjelder IKKE miljø/pris/velferd/oppskrifter/etikk. Ingen
      import implementert. **Neste anbefalte oppgave:** kontrollert testimport av 3–5 ingredienser fra
      Matvaretabellen (med mapping til `Ingredient`, `EvidenceItem`/`AttributeProvenance` per
      næringsverdi, snapshot/hash, og test av publiserbarhetsgaten med en reell approved kilde).
      Import er fortsatt **ikke** implementert.
- [x] **Arkitektur-oversikt oppdatert for skåring/publiserbarhet:** `docs/architecture/overview.md`
      beskriver nå de tre lagene i `packages/scoring` (masselag, faktabaserte per-porsjon-aggregeringer,
      heuristiske skårer) og publiserbarhetsgaten (provenance/kilde) vs. livssyklusporten. Rettet utdatert
      «(placeholder)»-omtale. Kun dokumentasjon.
- [x] **Kontrollert testimport fra Matvaretabellen (3–5 ingredienser):** liten, lokal snapshot-fixture
      (`packages/matvaretabellen/`) for havregryn (`05.003`), gulrot rå (`06.036`), røde linser
      tørre (`06.184`), tofu (`06.704`) og rapsolje (`08.235`) – generiske/rå basisvarer valgt og begrunnet i
      en eksplisitt mappingtabell. Mappingmodul: Zod-råschema, `foods`→`Ingredient` (status `needs_review`,
      IKKE eksempeldata), næringsverdier→`EvidenceItem` (per 100 g, kilde `src-matvaretabellen`,
      `retrievalMethod: api`, `reliabilityTier: high`, `snapshotHash`/`retrievedAt`, confidence 0.85) og
      `AttributeProvenance` per faktatall. Eksplisitt enhetsmapping til de ni tillatte `EvidenceValueUnit`-ene
      (kcal/kJ + gram-makroer). NB: `EvidenceItem.dimension` er en `ScoreDimension`, så næringstall bæres som
      `health` (input til helseskår); KILDE-godkjenningen skjer mot `SourceDimension` `nutrition`. Tester:
      råschema-validering, reproduserbar `snapshotHash`, Ingredient/EvidenceItem-validering,
      `assessEvidenceSourceApproval` passerer for `nutrition` men ikke `environment`, og
      `estimateRecipeNutrientsPerServing` bruker de importerte bevisene. API-et ble KUN brukt én gang for å
      lage snapshotet (`scripts/buildSnapshot.ts`, ingen runtime-/web-avhengighet, ingen Supabase, ingen
      fullimport, ingen scoringformel-endring). Se `docs/source-policy/reviews/matvaretabellen.md`. Gjenstår
      før større import: mappingreview, importkommando/workflow, DB-persistens, UI-visning og
      publiserbarhetsgate i faktisk brukerflyt.
- [x] **Admin-review av Matvaretabellen-testimport + pakkeuttrekk (ADR 0023):** flyttet importmodulen
      til den delte pakken `@etisk-mat/matvaretabellen` (`packages/matvaretabellen/`) slik at både web
      og worker kan lese den (apper avhenger av pakker, ikke av hverandre; web → worker unngått). Ny
      intern admin/dev-side `/admin/matvaretabellen-import` viser oversikt (antall ingredienser/
      `EvidenceItem`/`AttributeProvenance`, kilde, `sourceRecordId`, `retrievedAt`, fullimport=nei,
      kildegate-status), per-ingrediens mapping/metadata, næringspanel per 100 g (verdi,
      `EvidenceItem`-id, Matvaretabellen-kildekode, confidence, `AttributeProvenance`), felles kilde-/
      provenance-panel, kildegate-demo (`nutrition` ja / `environment` nei) og en næringsaggregator-demo
      (100 g havregryn). Server Component (verifisert med `next build`); ingen DB, ingen API-kall, ingen
      publisering, ingen flere ingredienser. Diskré lenker fra footer og `/admin/sources`. Neste steg:
      (a) mappingreview + Supabase-persistens for testimporten, eller (b) UI-shell når Claude Design er ferdig.
- [x] **Repository-forberedelse for Matvaretabellen-testimport:** lagringsuavhengig orchestrator
      `persistMatvaretabellenImport` (`packages/repository/src/import/matvaretabellen.ts`) som skriver de
      mappede domeneobjektene via eksisterende `Repository<T>`-porter (in-memory i test, Supabase senere) i
      avhengighetstrygg rekkefølge EvidenceItem → Ingredient → AttributeProvenance. Validerer mot
      domeneskjema + importinvarianter (ikke `published`, ikke eksempeldata, bevis → Matvaretabellen),
      referansesjekker at `src-matvaretabellen` finnes (oppretter den ikke), støtter `dryRun`, er
      idempotent (`upsert`) og returnerer strukturert resultat (created/updated/skipped + caveats +
      errors). **Ingen live Supabase**, ingen secrets, ingen ekstern DB; in-memory-tester dekker alle
      kravene. Bevisst utelatt (neste steg): `ProvenanceRun` (vokabular-/koblings-gap) og en faktisk
      Supabase-integrasjonstest (`source_snapshots` før `evidence_items`, service-role-miljø). Admin-siden
      er uendret (unngår web→repository-kobling).
- [x] **ProvenanceRun for Matvaretabellen-testimport (ADR 0024):** la til én GENERELL, kilde-agnostisk
      run-type `source_import` i `ProvenanceRunType` (domene + Supabase CHECK-migrasjon
      `20260608120000_*` + `verify.sql`-sjekk i migrasjons-CI) – ikke en Matvaretabellen-spesifikk type.
      `@etisk-mat/matvaretabellen`: `buildMatvaretabellenImportProvenanceRun` (gyldig `succeeded`-kjøring
      med deterministisk input/outputHash via `computeSnapshotHash`) og
      `attachProvenanceRunToMatvaretabellenImport` (setter `provenanceRunId` på alle tre entitetstyper,
      uten mutasjon). `persistMatvaretabellenImport` tar valgfritt `provenanceRun` + `provenanceRuns`-repo,
      skriver kjøringen først og sjekker `provenanceRunId`-konsistens; uten kjøring fungerer flyten som før
      (caveat). `/admin/matvaretabellen-import` viser run-id + input/outputHash. **Ingen live
      Supabase/Inngest**, ingen secrets, ingen flere ingredienser, ingen scoringendring, ikke `published`;
      verifisert med lint/typecheck/test + `next build`.
- [x] **Supabase-importtest mot ephemeral Postgres (ADR 0025):** integrasjonstest som skriver
      testimporten gjennom de EKTE `Supabase*Repository`-klassene mot en ephemeral Postgres (samme
      `postgres:16`-service som migrasjonsjobben), via tynne `pg`-backede stores som kaller de SAMME
      RPC-funksjonene/tabellene (`src/testing/pgStores.ts`). Tilkobling som `postgres`-superbruker speiler
      service-role (`BYPASSRLS`) server-side, så vi slipper PostgREST/JWT/`authenticator`-rolle. Fixture-
      id-er remappes til deterministiske UUIDv5 (produksjonsskjemaet har `uuid`-kolonner). Ny seed-funksjon
      `seedMatvaretabellenTestImport(repositories, { mapId })` seeder `SourceRecord` → `source_snapshots`
      (EvidenceItem-repoet validerer mot LAGRET snapshot) → persist (run → bevis → ingrediens → attributt).
      Testen kjører selv migrasjonene og verifiserer: 1 `ProvenanceRun` (`source_import`/`succeeded`,
      deterministisk `outputHash`), 5 `Ingredient` (`needs_review`, aldri `published`, `isExampleData:
      false`, `provenanceRunId` satt), 45 `EvidenceItem` (kilde `src-matvaretabellen`, `provenanceRunId`),
      45 `AttributeProvenance`, **idempotens** (andre kjøring → `updated`, ikke duplikat) og en **negativ**
      test (manglende `SourceRecord` → stopp før skriving, ingen delvis skriving). Egen CI-jobb
      `supabase-import` (gated på `DATABASE_URL`, så `pnpm test` uten DB hopper den over – enhetstestene
      forblir raske); in-memory enhetstest av seed-/remapping-logikken kjører i `test`-jobben. **Live
      Supabase er fortsatt ikke koblet til**, fortsatt bare 5 ingredienser, ingenting publiseres, ingen
      scoringendring. Neste steg: (a) live Supabase-seed i dev-prosjekt, (b) Inngest-workflow, eller
      (c) brukerrettet UI-shell.
- [x] **Guarded dev-seed + runbook for Matvaretabellen-testimporten:** forberedt – men IKKE kjørt – en
      trygg seed-mekanisme for et SENERE Supabase **dev/test**-prosjekt. CLI `pnpm seed:matvaretabellen:test`
      (`packages/repository/src/scripts/…`, kjøres via tsx) gjenbruker `prepareMatvaretabellenTestImport`/
      `seedMatvaretabellenTestImport` + Supabase-repositoryene. **Standard er dry-run** (skriver
      ingenting). Skriving krever eksplisitt opt-in og ALLE barrierer: `ALLOW_DEV_SEED=true`,
      `NODE_ENV !== "production"`, `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` til stede, og at
      Matvaretabellen-`SourceRecord` er approved/full/nutrition; `SEED_DRY_RUN=true`/`--dry-run` tvinger
      dry-run. Ren, testbar guard/plan-/runner-logikk (`devSeed.ts`) med injiserbar repo-bygger – fullt
      enhetstestet (guard-permutasjoner + write-path mot in-memory-repos, ingen live Supabase). Secrets
      leses kun fra miljø, logges aldri; target-host logges med dev-advarsel. `.env.example` utvidet
      (`ALLOW_DEV_SEED`/`SEED_DRY_RUN`); runbook `docs/runbooks/seed-matvaretabellen-dev.md`. **Ingen live
      Supabase i CI**, ingen Matvaretabellen-API-kall, ingen flere ingredienser, ingen publisering, ingen
      scoringendring. Neste steg: repo-eier kjører seeden manuelt mot et dev-prosjekt etter Supabase-oppsett.
- [x] **Manuell GitHub Actions-dev-seed for Matvaretabellen:** ny workflow
      `.github/workflows/seed-matvaretabellen-dev.yml` (KUN `workflow_dispatch` – aldri push/PR, aldri
      automatisk) som lar repo-eier kjøre dev-seeden fra nettleseren uten lokal terminal. Inputs:
      `dry_run` (default true), `allow_write` (default false), `confirm_target` (påkrevd – må være `DEV`).
      Skriving tillates KUN når `dry_run=false` + `allow_write=true` + `confirm_target=DEV`; da settes
      `ALLOW_DEV_SEED=true`/`SEED_DRY_RUN=false`, og seed-scriptets egne guards fra #51 må fortsatt passere
      (defense-in-depth). Bruker GitHub Environment `development` for secrets (`SUPABASE_URL`/
      `SUPABASE_SERVICE_ROLE_KEY`), kjører preflight (lint/typecheck/test) før seed, og skriver en
      strukturert **Step Summary** (modus, plan-tellinger, per-fase created/updated/skipped, caveats/feil,
      «kun 5 testingredienser»). Ny ren `formatDevSeedStepSummary` + script skriver til
      `GITHUB_STEP_SUMMARY` når satt (begge enhetstestet); secrets logges aldri. Runbook utvidet med
      «Kjøring fra GitHub Actions». **Workflowen er ikke kjørt**, ingen secrets i repo, ingen live Supabase
      i CI, ingen Matvaretabellen-API-kall, ingen flere ingredienser, ingen publisering, ingen
      scoringendring. Neste steg: repo-eier setter GitHub-secrets i `development` og kjører dry-run manuelt.
- [x] **Manuell GitHub Actions-migrering for Supabase development:** ny workflow
      `.github/workflows/migrate-supabase-development.yml` (KUN `workflow_dispatch` – aldri push/PR, aldri
      automatisk) som lar repo-eier kjøre `supabase/migrations/*.sql` mot et **dev/test**-prosjekt fra
      nettleseren – **før** dev-seed. Inputs: `confirm_target` (påkrevd – må være `DEV`), `dry_run`
      (default true), `allow_migrate` (default false). Faktisk migrering tillates KUN når `dry_run=false`
      + `allow_migrate=true` + `confirm_target=DEV`; scriptets egne guards må også passere
      (`NODE_ENV != production`, `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` til stede). DDL kjøres via en
      ekte Postgres-tilkobling (`SUPABASE_DB_URL`/`DATABASE_URL`) siden service-role ikke kan kjøre DDL via
      PostgREST – mangler den, gis en tydelig feil og ingenting kjøres. Ny ren, testbar guard-/plan-/runner-
      logikk (`packages/repository/src/migrate/devMigrate.ts`, kjøres via `pnpm migrate:supabase:development`)
      med injiserbar `pg`-executor (lazy-importert, kun i write-modus) som leser filene sortert, **stopper
      ved første SQL-feil** og er idempotent (migrasjonene er `create ... if not exists`/`create or replace`).
      Strukturert **Step Summary** (modus, mål-host uten secrets, antall + kjørerekkefølge, kjørte filer,
      status, neste steg: seed dry-run). Bruker GitHub Environment `development`; kjører preflight
      (lint/typecheck/test) før migrering. Fullt enhetstestet (guard-permutasjoner: dry-run default,
      manglende/feil `confirm_target`, `allow_migrate=false`, `NODE_ENV=production`, manglende env/tilkobling,
      deterministisk sortering; write-path mot injisert executor). Runbook
      `docs/runbooks/migrate-supabase-development.md`; `.env.example`/`supabase/README.md`/overview oppdatert.
      **Workflowen er ikke kjørt**, ingen secrets i repo, ingen live Supabase i CI, ingen Matvaretabellen-
      API-kall, ingen seeding, ingen domene-/scoringendring. Neste steg: repo-eier setter `development`-
      secrets (inkl. `SUPABASE_DB_URL`), kjører dry-run, deretter faktisk migrering, så dev-seed.
- [x] **Faktabasert næringspanel i brukerflaten (`/recipes`):** første gang kildebelagte tall vises for
      brukere. Ny demo-oppskrift (`apps/web/src/data/factual-nutrition.ts`) bygd på de fire importerte
      Matvaretabellen-ingrediensene (røde linser, gulrot, tofu, rapsolje) oppgitt i gram, slik at masse
      løses direkte uten tetthet. `estimateRecipeNutrientsPerServing` beregner per-porsjon-energi og
      gram-makroer fra per-100g-bevisene i `@etisk-mat/matvaretabellen` (ingen oppdiktede tall; dekning
      `complete`). Oppskriften selv er `isExampleData: true`, ikke `published`; næringspanelet er tydelig
      merket «Kildebelagt – Matvaretabellen» med hentedato og forbehold (foreløpig, ikke validert).
      Test (`factual-nutrition.test.ts`) verifiserer skjemavalidering, full massedekning, kjernedekning
      (salt = 0 g for rå råvarer er korrekt) og positivt protein/fiber. Ingen DB, ingen API-kall, ingen
      ny skåringsformel, ingen domeneendring. Verifisert med lint/typecheck/test + `next build`.
- [x] **Live Supabase tatt i bruk (dev) + web leser fra databasen:** repo-eier satte opp et Supabase
      **dev**-prosjekt, la `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`/`SUPABASE_DB_URL` i GitHub-miljøet
      `development`, og kjørte migrerings- og seed-workflowene (først dry-run, så ekte) via GitHub Actions.
      Resultat i dev-DB: 11 migrasjoner, 1 kilde, 5 snapshots, 1 ProvenanceRun, **5 ingredienser**, 45
      EvidenceItem, 45 AttributeProvenance (alle `needs_review`, `isExampleData: false`). NB: bruk
      **Session pooler**-tilkoblingen for `SUPABASE_DB_URL` (IPv4) – direct connection er IPv6-only og
      feiler fra GitHub-runnere. Web: `@etisk-mat/repository` lagt til som web-avhengighet +
      `transpilePackages`; ny server-side `getLiveIngredients` (`apps/web/src/data/live-ingredients.ts`)
      leser via `SupabaseIngredientRepository.list()` med service-role-klient, og `/ingredients` viser nå
      en «Fra databasen»-seksjon øverst. Pen fallback (`not_configured`) når miljøet mangler nøkler (lokalt/
      CI), og fanget feiltilstand. `force-dynamic` for ferske lesninger. Test av fallback-kontrakten.
      Gjenstår: deploy (Vercel) så dataene vises på et publisert nettsted; live nærings-/oppskriftsvisning.
- [x] **Deploy på Vercel + næringstall per 100 g fra databasen:** appen er publisert på Vercel (Root
      Directory `apps/web`, miljøvariabler `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`), og auto-deployer
      ved hver push til `main`. `/ingredients` viser nå også **næringsinnhold per 100 g** (energi + gram-
      makroer) for hver databaseingrediens, lest fra `health`-bevisene. `getLiveIngredients` henter alle
      bevis i én spørring via `createSupabaseEvidenceItemStore(client).selectAll()` (ingen N+1) og bygger
      `ingredientId → { value_unit → verdi }` for `per_100g`-bevis. Fallback/feilhåndtering uendret.
      Verifisert med lint/typecheck/test + `next build`; live verifisert på den publiserte siden.
- [x] **Ingrediensdetaljside med provenance (`/ingredients/[slug]`):** ny dynamisk side som leser én
      ingrediens (på `slug`) fra databasen med ALLE per-100g `health`-bevisene, og viser hver
      næringsverdi med kilde-påstand, **confidence** og kildenotat (Matvaretabellen-kildekode) i en
      tabell. `getLiveIngredientDetail(slug)` (`not_configured`/`not_found`/`error`/`ok`), polymorf-
      filter (`subject_type = ingredient`), visningsrekkefølge energi→makroer. Listekortene lenker til
      detaljsiden. Gjør «forklarbar og sporbar»-løftet konkret på ingrediensnivå. Verifisert med
      lint/typecheck/test (inkl. detaljens not_configured-kontrakt) + `next build`.

## Neste anbefalte oppgaver

### Produkt og brukeropplevelse
- [~] **Veiledet matlagingsmodus («presentasjonsmodus»):** interaktiv, fortløpende steg-for-steg-
      veiledning med «play»-knapp, mise en place (klargjør alt først), utstyrsliste, og **flere parallelle
      timere**. Se `docs/product/guided-cooking-mode.md` for full beskrivelse, datamodell-skisse,
      foreslåtte forbedringer og mulig fasing.
  - [x] **Fase 1 – domenemodell (ADR 0026):** strukturert `RecipeStep`-skjema i `packages/domain`
        (`kind`-vokabular, påkrevd `text`-fallback, `ingredientRefs` med valgfri mengde, `equipment`,
        valgfri parallell-`timer`, `dependsOn`, `sensoryCue`) + tester. Kun datakontrakt – ingen
        `Recipe`-kobling, persistens, agent-generering eller UI ennå.
  - [~] **Fase 2 – steg-bygger:** deterministisk `buildGuidedSteps(recipe, ingredientsById)` i
        `@etisk-mat/scoring` som lager mise en place + ett strukturert steg per fritekst-linje, med
        heuristisk `kind` og auto-gjenkjente timere («3 minutter»→180 s). Ren/testbar, ingen KI/nettverk.
        Gjenstår: KI-agent-generering (validert JSON, confidence, `ProvenanceRun`, review-status) som
        forfiner stegene – krever tilkobling til modellleverandør (egen, senere fase).
  - [~] **Agent-prompt forberedt:** versjonert `guidedStepGenerationPrompt`
        (`guided-step-generation@0.1.0`, `packages/prompts`) som koder inn fire-fase-flyten (Ingredienser
        → Utstyr → Forberedelser → Tilbereding), kategorisert «finn frem», utstyrsutledning (inkl.
        mellomlagringsbeholdere), `recipeIngredientPosition`-referanser, timere og `confidence`/
        `needs_review`. Bygger kun tekst (ingen API-kall); klar når en modell senere kobles på.
  - [~] Fase 3 – kobling til `Recipe` + persistens. **Design klart (ADR 0027):** egen `recipe_steps`-
        tabell (komposittnøkkel `(recipe_id, position)`, atomisk RPC, `jsonb` for refs/utstyr/dependsOn,
        nullable `provenance_run_id`), eget `SupabaseRecipeStepRepository` (uendret `Recipe`-kontrakt),
        pre-sjekk av `recipeIngredientPosition`, og ny `guided_step_generation` run-type. Implementasjon:
    - [x] **`guided_step_generation` run-type:** lagt til i `ProvenanceRunType` (domene) + CHECK-migrasjon
          `20260609130000_*` + `verify.sql`-sjekk i migrasjons-CI + domenetest. Speiler `source_import` (ADR 0024).
    - [x] **`recipe_steps`-migrasjon + atomisk RPC:** tabell (komposittnøkkel `(recipe_id, position)`,
          cascade, RLS, `jsonb`-felt, nullable `provenance_run_id`-FK) + `replace_recipe_steps`-RPC; verifisert
          i migrasjons-CI. Skjema-doc oppdatert.
    - [x] **`SupabaseRecipeStepRepository` + mapping:** `replaceForRecipe` (validerer, krever unik `order`,
          pre-sjekker `recipeIngredientPosition` mot `recipe_ingredients`, skriver atomisk via RPC) +
          `listByRecipe` (`fromRecipeStepRow`). Skriver validerte `RecipeStep` rett som jsonb (domenefeltene
          matcher RPC-en). Enhetstestet med injisert store.
    - [ ] Gjenstår: lese/skrive i app + agent-generering (etter resten av design-reskinnen / modell-tilkobling).
  - [~] **Fase 4 – presentasjonsmodus-UI:** ny rute `/recipes/[slug]/cook` (server) bygger steg via
        `buildGuidedSteps` for eksempeloppskriftene og rendrer klient-komponenten `CookingMode`: ett steg
        om gangen (Forrige/Neste + framdrift), «Start timer» med **flere parallelle nedtellinger** i en
        bunnstripe (pip + «Ferdig!» ved 0), skjerm-våken (wake lock, best-effort). «▶ Start veiledet
        matlaging»-knapp på `/recipes`.
  - [x] **Kategorisert «finn frem»-sjekkliste (repo-eier-tilbakemelding):** «Finn frem»-steget vises som
        en avkryssingsliste gruppert etter ingredienskategori (kryddere/grønnsaker/oljer samlet); avkrysset
        rad blir delvis gjennomsiktig. Eksempeloppskriftene fikk realistiske tider så timerne kan testes.
  - [x] **UX-runde 2 (repo-eier-tilbakemelding):** liten forbokstav i ingredienslister; auto-videre når
        alt er krysset av; Forrige-knapp OVER kortet og Neste-knapp UNDER, begge med forhåndsvisning av
        nabokortet; tastatur-navigasjon (pil/mellomrom/backspace); serielle timere (Start-knappen disables
        med «Vent til forrige timer er ferdig om mm:ss» mens en timer løper); avslutnings-hilsen i 2 s.
        Gjenstår fra ønskelisten: ekte PARALLELLE timere krever steg-metadata (parallell/avhengighet) –
        agent-oppgave.
  - [x] **Opplesing (TTS) + lengre hilsen:** «🔊 Les opp»-bryter som leser gjeldende steg på norsk
        (`SpeechSynthesis`, best-effort) håndfritt, leser nytt steg ved hvert bytte og stopper ved av/
        avslutning. Avslutnings-hilsenen forlenget til 4 sekunder.
  - [x] **Avkryssing + lagret framdrift:** framdrift (gjeldende steg, avkryssede ingredienser, fullførte
        steg) lagres lokalt per oppskrift (`localStorage`), så man kan ta en pause og fortsette der man
        slapp. Fullførte steg markeres «✓ Fullført» (også i Forrige-forhåndsvisningen). «Start på nytt»-
        knapp nullstiller; framdriften ryddes ved fullføring.
  - [x] **Designsystem-reskin av matlagingsmodusen (Claude Design-handoff):** cook-modusen følger nå
        Etisk Mat-designsystemet (varme nøytraler + leire, serif-display, egne tokens) i stedet for den
        generiske emerald/gray-Tailwind-paletten. Tokens + cook-stiler + responsiv variant i `globals.css`;
        `CookingMode.tsx` reskinnet med `.emd-cook*`-klasser, linje-ikoner og chip-toner per steg-type,
        som en fokus-modus (fast overlay over global nav). **All logikk uendret.** Designreferansene fra
        handoffen ligger i `design/` (README + prototype + skjermbilder). Fonter (Source Serif 4, Hanken
        Grotesk, IBM Plex Mono) lastes via `@import`.
  - [x] **Reskin av øvrige brukerflater til designsystemet (4 PR-er):** komponent-CSS app-bredt + global
        ramme (nav/banner/footer/bakgrunn) + forside; delte UI-komponenter (`Card`/`ScoreBar`/
        `ExampleDataBadge`) + oppskriftssiden; ingredienser + ingrediensdetalj; metode + om. Varme
        nøytraler + leire + serif overalt; tabell-semantikk bevart. Admin/dev-sider beholder gammel stil.
  - [ ] Gjenstår: dødtid-forslag under lange timere, og å kjøre modusen på DB-oppskrifter (fase 3).
  - [~] **Fire-seksjons oppskriftsstruktur (repo-eier-visjon):** Ingredienser, Utstyr, Forberedelser,
        Tilbereding. **Innført i matlagingsmodusen:** `buildGuidedSteps` bygger nå fire seksjoner –
        `gather_ingredients` → `gather_equipment` (fra `recipe.equipment`) → forberedelser
        (`preparationSteps`) → tilbereding (`cookingSteps`), med grasiøs fallback til flat `steps` når de
        strukturerte feltene mangler (bakoverkompatibelt). Cook-UI-et viser utstyret som en avkryssingsliste
        (samme mønster som «finn frem»-ingrediensene, med lagret framdrift). Gjenstår: skjul/vis for
        Utstyr/Forberedelser, kategorisering av utstyr, og agent-basert utstyrsutledning + prep/tilbered-
        separasjon for vilkårlige (ikke håndskrevne) oppskrifter. Se `docs/product/guided-cooking-mode.md`.
- [~] **Naturlige/telte enheter uten tvungen masseomregning (ADR 0029):** `canonicalQuantity`/
      `canonicalUnit` er nå **valgfrie for `stk`** (påkrevd + konsistenssjekket for g/ml/ts/ss som før).
      Telte råvarer uten kjent standardvekt («frø fra 3 kardemommekapsler») kan lagres uten masse.
      Masselaget gir `missing_canonical_mass` (ingen massebidrag, ingen feil); provenance-/publiserbarhets-
      gaten krever ingen masse-faktatall for slike linjer. DB: `recipe_ingredients.canonical_quantity/-unit`
      gjort nullable + paringssjekk (verifisert i migrasjons-CI). `stk` beholdes i visningen.
      **Gjenstår (bevisst utsatt, ADR 0029):** sammensatte/kvalifiserte mengder (egen «fri mengde»-
      representasjon eller note-basert), og kildebelagte `gramPerPiece`-standardvekter der vi *ønsker*
      masse. Se `docs/product/natural-and-count-quantities.md`.

### Stabilisering (oppfølging fra Fase 9A-audit)
- [x] Harmonisér referanse-eksistenssjekk i repositoryene (Fase 9B-2B, ADR 0020).
- [x] Samle de strukturelt like `provenanceRunExists`-portene til én delt port (Fase 9B-2A).
- [x] Integrasjonstest som kjører alle migrasjonene mot en ephemeral Postgres (fanger skjema-drift).
      Innført i Fase 9B-1 (`migrations`-jobb i CI + `supabase/test/`).

### Datagrunnlag og policy
- [~] Konkretiser **godkjente** kilder: vurder lisens/bruksrett og sett `approvalStatus = approved` per kilde. Kandidatliste + `SourceRecord`-register + praktisk vurderingsflyt (`/admin/sources`, `docs/source-policy/source-approval-policy.md`) er på plass. **Matvaretabellen er menneskelig godkjent for `nutrition`** (første reelle approved-kilde), og en **kontrollert testimport av 3–5 ingredienser** er gjennomført (`packages/matvaretabellen/`). Gjenstår: vurdering av øvrige kandidatkilder per dimensjon, og oppskalering av importen (mappingreview, workflow, DB, UI).
- [x] Enhetshåndtering for antall/stykk: `stk` innført, med standardvekt `gramPerPiece` eller eksplisitt `canonicalQuantity` som sporbart grunnlag (ADR 0006).
- [x] Tetthetsbasert konvertering volum→masse (`ml`→`g`) der `densityGramPerMl` finnes: forklarbart
      masselag i `@etisk-mat/scoring` (`mass.ts`). Gjenstår: `AttributeProvenance` på `densityGramPerMl`
      før bruk i publiserte skårer, og selve masse-vektede aggregeringen.
- [x] **Dekningshjelper for masse-faktatall (ADR 0022):** `assessMassProvenanceCoverage` rapporterer
      provenance-dekning + `publishable` for en oppskrifts masse-faktatall (tester for de tre
      `stk`-veiene + manglende provenance). Ren sjekk, ingen håndheving.
- [ ] **Ta provenance-/kildegaten i faktisk bruk:** fest `AttributeProvenance` for konkrete faktatall
      og sett kilder til `approved` (forutsetter reell lisens-/bruksrettsvurdering – en bevisst
      menneskelig beslutning, ikke automatisert). Eventuell confidence-terskel når terskler innføres.

### Domene og validering
- [x] ID-strategi: bred `Id` beholdt, `Uuid`/`ProductionId` + `isUuid`/`isFixtureId` innført (ADR 0009). Innstramming til UUID skjer i persistenslaget.
- [ ] Normalisér kilder: eget `sources`-register med `sourceId`-referanse (nå er `SourceMetadata` innebygd).
- [x] Kontrollert enhetsvokabular for `EvidenceItem.valueUnit` (`EvidenceValueUnit`, ADR 0010); `valueUnitText` som tillegg for spesialtilfeller.
- [ ] Definér lagringsmodell (DB-skjema) avledet av domenemodellene.

### Scoring
- [x] `health`-formel på ingrediensnivå (`health@0.2.0`, heuristisk: fiber/protein positivt;
      salt/sukker/mettet fett negativt, per 100 g; se `docs/scoring/health-0.2.0.md`). Gjenstår:
      kalibrering mot kildebelagt næringsdata (ikke validert ennå), energitetthet/flere variabler.
- [x] Utvid `EvidenceValueUnit` med `g_sugar`/`g_saturated_fat` (+ koordinert `evidence_items`
      DB-CHECK-migrasjon) og ta dem inn som negative variabler – gjort i `health@0.2.0`.
- [x] Oppskriftsaggregering for `health` (`health-recipe@0.2.1`, massevektet snitt av `health@0.2.0`,
      basis per_100g; delvis-dekning + dekningsbasert confidence; forklarende per-porsjon-
      massekontekst). Gjenstår: øvrige dimensjoner og kalibrering.
- [x] Faktabaserte per-porsjon-næringsmengder (`estimateRecipeNutrientsPerServing`, ADR 0021
      strategi C): konkrete gram per porsjon for fiber/protein/salt/sukker/mettet fett, med
      massedekning + delsum-merking. Ingen Score, ingen normalisering.
- [ ] Egen `per_serving`-helseskår (normalisert): semantikk avklart og bevisst utsatt i ADR 0021
      (krever terskler/valideringsgrunnlag; egen formelversjon + `dataVersion` med masse/servings +
      lav confidence ved manglende dekning når den lages).
- [x] Faktabasert per-porsjon-kostnad for `price` (`estimateRecipePricePerServing`, NOK, masse-vektet).
      Gjenstår: evt. normaliserte prisskårer når metodikk/terskler finnes. (`availability` er
      fjernet – se ADR 0089.)
- [x] Confidence fra dekning/kvalitet på bevis – innført i `health@0.1.0` (dekning × snitt av
      `EvidenceItem.confidence`); mønsteret skal gjenbrukes i øvrige formler.

### Agentpipeline (ADR 0052)
- [x] **ADR 0051 vedtatt** (repo-eier 2026-06-12): crawling kun fra domener med `approved` +
      `allowedUse: full` + `recipe`-dimensjon. CLAUDE.md presisert; policy-dokument
      `docs/source-policy/recipe-crawling-policy.md` opprettet.
- [~] Domeneutvidelser: GJORT i domenet (`RecipeCandidate` + statusmaskin, `RejectedCandidate`,
      `MIN_ETHICS_SCORE`, `form`/`condition`/`isGarnish` på `RecipeIngredient`). Gjenstår:
      Supabase-migrasjoner (`recipe_candidates`, `rejected_candidates`, nye
      `recipe_ingredients`-kolonner) + repositoryer.
- [x] Stilguide for standardisering (`RECIPE_STYLE_RULES` + docs) + prompt-splitt: ny
      `recipe-extraction@0.1.0` (kildespråk, kun felter, ingen prosa) separat fra
      `recipe-standardization@0.3.0`; `ExtractedRecipe`-skjema + `extractRecipe`-workflow.
- [x] `recipe-dedup@0.1.0`-prompt (semantisk «samme rett?», lav terskel) + `dedupRecipe`-workflow
      med referanse-lås + deterministiske fingeravtrykk-nøkler (`normalizeSourceUrlKey`/
      `normalizeTitleKey`). Selve forfilter-oppslaget (mot korpus/arkiv) kommer i orkestratoren.
- [x] Fagagent-instanser (ernæring/miljø/dyrevelferd): `evidence-gathering@0.3.0` med
      fagrolle-veiledning per dimensjon + `GatheredEvidence`-skjema + `gatherEvidence`-workflow
      med dimensjons-/subjekt-/kildelåser; `assessEvidenceSourceApproval` håndhever fortsatt
      kildegodkjenningen deterministisk før publisering.
- [x] Utstyrsregler R1–R9 inn i `guided-step-generation@0.2.0` (eksplisitt regelsett +
      beholder-gruppering etter tilsetningstrinn).
- [x] Orkestrator: import- OG vurderingshalvdelen er kjørbar fra én kommando. `pnpm pipeline run`
      (ADR 0086, `orchestrateCli.ts`) crawler (valgfritt) → `start`-er innboksen → avanserer hver
      kandidat: deterministiske steg (acquire-gaps, bevis, skåring) kjøres direkte, KI-steg via en
      injisert `respond`-funksjon (uten den: stopp + handoff-rapport til Routine; med den, f.eks.
      Anthropic-adapteren: helt til published/needs_review). `runImportPipeline` (in-memory) består.
      Gjenstår: koble `respond` til den sovende leverandør-adapteren (API-nøkkel), Routine-trigger,
      og at orkestratoren også kjører `apply-recipe-reviews` + `sync:recipes`.
- [x] **Crawler/henter (ADR 0086):** deterministisk `@etisk-mat/recipe-crawler` (robots.txt-parser,
      identifiserende User-Agent, rate limit/crawl-delay, snapshot via rå wikitekst, seen-sjekk mot
      `normalizeSourceUrlKey`). Tynt MediaWiki-API-lag (injiserbar fetch). Første godkjente
      crawlekilde: **Wikibooks Cookbook** (`src-wikibooks-cookbook`, CC BY-SA 3.0, repo-eier-godkjent
      2026-06-15) med kuratert frøliste på 5 enkle oppskrifter. CLI: `pnpm pipeline crawl
      [--limit N] [--dry-run]`. Testet med injisert nett (ingen live crawling i CI). GJENSTÅR
      (MANUELT/repo-eier): legg `en.wikibooks.org` i egress-allowlisten – uten det svarer hentingen
      403 og crawleren feiler forklarende. Per-domene må fortsatt godkjennes enkeltvis før crawling.

### Plattform
- [x] **Koble til Supabase/Postgres** (env via `.env`, aldri i repo): koblet til og i aktiv bruk – 36
      migrasjoner, Supabase Auth (konto/favoritter/handleliste/admin). Se ADR 0011–0018, 0047, 0105.
- [~] **Frakoblet agent-kjøringslag (`@etisk-mat/agents`, ADR 0030):** `ModelClient`-port + `runAgent`
      som validerer modell-output mot domeneskjema og pakker det i en `ProvenanceRun` (succeeded/
      needs_review/failed). Frakoblet stub + fulle tester. **Leverandør valgt og adapter bygget
      (ADR 0050):** Anthropic, `claude-opus-4-8`, `createAnthropicModelClient` i `apps/worker`.
      Gjenstår (krever repo-eier): legg `ANTHROPIC_API_KEY` i `.env`/GitHub-secret og kjør
      røyktesten; deretter confidence-rubrikk + retry/kritikk som ADR.
- [~] **`standardize-recipe`- og `build-ingredient`-workflowene (frakoblet, ADR 0030):** `apps/worker`
      har nå ekte, komponerbare `standardizeRecipe(input, client)` og `buildIngredient(input, client)` som
      bygger prompten (`@etisk-mat/prompts`), kjører den gjennom `runAgent` og validerer mot
      `Recipe`/`Ingredient` → `ProvenanceRun`. Tar en injisert `ModelClient` (stub i test), gjør ingen
      nettverkskall, lagrer ingenting.
- [~] **Kanoniserings-agent (frakoblet, ADR 0030):** `IngredientCanonicalization`-skjema (domene) med
      avgjørelse `match_existing`/`create_new`/`needs_review`, alias-/kategoriforslag og en terskel
      (`MIN_MERGE_CONFIDENCE`) som håndhever «ingen aggressiv merge». Prompt
      (`ingredient-canonicalization@0.1.0`) + `canonicalizeIngredient(input, client)`-workflow på samme
      frakoblede mønster.
- [~] **Skeptiker-agent (frakoblet, ADR 0030):** `SkepticReview`-skjema (domene) med status
      `pass`/`pass_with_warnings`/`fail`, kategoriserte funn, påkrevde handlinger og publiseringsblokkere
      – håndhever at røde flagg gir `fail` og at `pass` er fri for kritiske funn. Prompt
      (`skeptic-review@0.1.0`) + `runSkepticReview(input, client)`-workflow (run-type `evidence_review`,
      steg `critique`).
- [~] **Kildesøk-agent (frakoblet, ADR 0030):** `SourceCandidate`/`SourceSearchResult`-skjema (domene) +
      en DETERMINISTISK `enforceSourceAllowlist(candidates, allowlist)` som kun slipper gjennom kandidater
      fra godkjente domener (subdomener støttet) og tillatte dimensjoner – agenten kan ikke utvide
      allowlisten («ingen fri crawling»). Prompt (`source-search@0.1.0`) + `searchSources(input, client)`-
      workflow (run-type `source_import`, steg `source_review`) som kjører agenten og håndhever allowlisten.
- [~] **Forklarings-agent (frakoblet, ADR 0031):** `Explanation`-skjema (domene: `shortText` i klart
      språk + `technicalText` + `caveats[]`), ny run-type `explanation_generation` (additiv migrasjon av
      `provenance_runs.run_type`-CHECK, verifisert i `verify.sql`), prompt (`explanation-generation@0.1.0`,
      forbyr nye vurderinger) og `generateExplanation(input, client)`-workflow. Produserer de to
      forklaringene publiserings-gaten krever.
- [~] **Monitor-agent (frakoblet, ADR 0030):** `MonitorReview`-skjema (domene: shouldReview,
      triggerReason, newFindings[], likelyScoreImpact, diffSummary, recommendedNextStep, confidence;
      konsistensregler + subjekt-binding), prompt (`monitor-review@0.1.0`, forbyr direkte
      skåroppdatering og egen kildehenting) og `runMonitorReview(input, client)`-workflow (run-type
      `evidence_review`, steg `source_review`). Produserer kun review-kandidater med diff. Gjenstår:
      fagagentene/skåring (blokkert på skåringsmetodikk-beslutninger), ekte leverandør-adapter,
      Inngest-trigger.
- [~] **Publiserings-gate (deterministisk):** `evaluatePublication(input)` + `PublicationDecision`-skjema
      (domene) – en DETERMINISTISK guardrail (ikke KI) som avgjør publish/hold ut fra de ikke-forhandlelige
      kravene: kilde (provenance), ikke eksempeldata, confidence over `MIN_PUBLISH_CONFIDENCE`, ingen åpne
      røde flagg fra skeptikeren, og at kort+teknisk forklaring finnes. Samler alle blokkere. Gjenstår:
      forklaringsgenerering (eget LLM-steg), kildesøk-/monitor-agentene, `score`-workflowen (blokkert på
      skåringsmetodikk-beslutninger), ekte leverandør-adapter, Inngest-trigger.
- [ ] Sett opp Inngest-trigger i `apps/worker` (kobler arrangementer til `standardizeRecipe` m.fl.).
- [ ] Legg til `.env.example` når miljøvariabler trengs.
- [ ] Deploy-oppsett (Vercel).

### Verktøy/CI
- [ ] Vurder `eslint-config-next` for Next-spesifikke regler.
- [ ] Vurder Prettier for formatering.
- [ ] Vurder Turborepo/Nx hvis antall oppgaver/pakker vokser.
- [ ] Vurder byggesteg for pakker hvis rene Node-konsumenter trenger kompilat.

- [x] **Handlingsorientert admin-forside (ADR 0072):** `/admin` er nå et dashbord med «Trenger
      oppmerksomhet» (ingrediens-review, needs_review-oppskrifter, innboks, **åpne review-problemer** –
      med antall + CTA), «Oversikt» (telletall) og «Verktøy» (forklart i klartekst). `loadAdminDashboard`
      + ren/testet `countCandidateStatuses`. Åpne review-problemer (ADR 0102) telles på tvers av
      oppskriftene (`loadAllReviewIssues` × `pendingReviewIssues` mot Supabase-resolusjonene), så
      detektorene (uklar mengde, ubrukt utstyr/ingrediens, feilplassert steg …) er synlige fra forsiden.
      Pipeline-lista viser nå et «N åpne problemer – se og løs →»-anker per IKKE-forkastede kandidat med
      åpne problemer (også `published` som beholdt warning-issues), og forsidetallet teller alle slike
      kandidater – så tallet har alltid en vei videre til detaljsiden der de løses (lukker blindveien
      Codex fant i #275). GJENSTÅR: egen handlingsflate for `needs_review`-oppskrifter
      (overstyr/forkast/rediger) + redigering av ferdige oppskrifter.
