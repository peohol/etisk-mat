# ADR 0111: Fase 2 – fullføre de deterministiske review-deteksjonene

- Status: Akseptert
- Dato: 2026-06-26
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 2) og kartleggingen i
  `pipeline-admin-kartlegging.md`; ADR 0102/0103 (generalisert review-modell), ADR 0069 (miljøbevis),
  ADR 0075 (velferdsbevis), ADR 0021 (faktabaserte per-porsjon-mengder). CLAUDE.md-prinsipp 8
  (aggreger fra underliggende data), 9 (deterministiske tall, ingen LLM på faktatall).

## Kontekst

Review-modellen (ADR 0102/0103) definerer 16 issue-typer, men bare 5 av deteksjonene var implementert
(form-issues på linjene, ubrukt utstyr/ingrediens, feilplassert steg, manglende dyrevelferd). Visjonens
fase 2 ber om å fullføre detektorkatalogen slik at admin faktisk ser datahullene:
`composite_ingredient`, `ill_defined_quantity`, `missing_environment`, `missing_price`,
`missing_kcal_scaling`.

Deteksjonslaget er bevisst RENT (`packages/domain/src/reviewIssueDetection.ts`): funksjonene tar fakta
inn og kaster aldri. Alle data-/bevis-oppslag (som krever stores) gjøres i pipeline-laget
(`apps/worker/src/pipeline/steps.ts`, `runReviewStep`), som så mater de rene detektorene. Dette holder
faktatallene deterministiske (CLAUDE.md-prinsipp 9) og detektorene trivielt testbare.

## Beslutning

Legg til fire nye deterministiske detektorer + plumbingen de trenger:

1. **`missing_environment`** (per linje, `warning`): reelle (ikke-eksempel) ingredienslinjer uten
   miljøbevis. Miljøbevis (Poore & Nemecek / AGRIBALYSE / DeDuCE) hentes allerede i pipelinen.
2. **`missing_price`** (per linje, `warning`): reelle linjer uten prisbevis (NOK per 100 g / per kg).
   Ny VALGFRI port-metode `EvidenceStorePort.priceFor` (SSB/Kassalapp er ikke koblet på i fil-pipelinen
   ennå – mangler metoden, hopper deteksjonen over). Bruker `findPricePerGram` (`@etisk-mat/scoring`)
   for å avgjøre om beviset er brukbart.
3. **`composite_ingredient`** (per linje, `warning`): «ingredienser» som EGENTLIG er en egen oppskrift.
   DETERMINISTISK eksakt tittelmatch (`normalizeTitleKey`) av ingrediensens kanoniske navn mot KJENTE
   oppskrifter i korpuset – treffer det, bør den flettes inn som underoppskrift (CLAUDE.md-prinsipp 8)
   i stedet for å skåres som én svart boks. Ingen navne-heuristikk/LLM (unngår falske positiver).
4. **`missing_kcal_scaling`** (oppskriftsnivå, `warning`): energidata FINNES (minst én linje har
   kcal-bevis), men retten kan ikke skaleres pålitelig på energi fordi noen linjer mangler masse eller
   kcal-bevis. Faktaene kommer fra det deterministiske `estimateRecipeNutrientsPerServing` (ADR 0021).

### «Source-active»-gaten (mot støy)

`missing_environment`/`missing_price` flagges KUN når datakilden faktisk gir data for retten (minst én
linje har bevis). Da unngår vi å oversvømme review-køen med ett funn per ingrediens når en kilde ikke er
koblet på i det hele tatt – men flagger de reelle hullene når dekningen er delvis. Eksempeldata-retter
hoppes helt over. (Velferd har sin egen relevans-gate: kun animalske kategorier.)

### Alvorlighet og publisering

Alle fire er `warning` – de BLOKKERER ikke publisering (manglende data senker confidence / vises som
«Ikke vurdert», ADR 0093/0094). De løftes for admin via review-køen og admin-dashbordet. Effektuerings-
handlingene (`enter_data`/`incorporate_subrecipe`) hører til apply-laget og kobles på i fase 3; inntil da
tilbyr `resolutionActionsForIssueKind` `dismiss`/`requeue` for de nye typene (ingen stille hopp).

### `ill_defined_quantity` – allerede komplett

Den eksisterende deteksjonen (`unspecifiedQuantity: true`) er den ENESTE uklare-mengde-tilstanden
domenet kan uttrykke: `RecipeIngredient`-skjemaet håndhever allerede `displayQuantity`+`displayUnit`
(positive) for alle andre linjer, og `stk`-uten-masse er en BEVISST tillatt tilstand (ADR 0029/0099,
`missing_canonical_mass`), ikke en uklar mengde. Å legge til en ekstra sjekk her ville innført falske
positiver i strid med ADR 0029. Deteksjonen regnes derfor som komplett; ingen kodeendring.

## Konsekvenser

- Admin ser nå datahull for miljø, pris og energi-skalerbarhet, og «ingredienser» som er forkledde
  oppskrifter – alt deterministisk, uten LLM på faktatall, og uten å blokkere publisering.
- Ny valgfri port-metode `priceFor` + `priceEvidence`-overstyring i fil-storen (testbar; aktiveres når en
  priskilde kobles på). 14 nye tester (domene + pipeline). Eksisterende oppskrifter får de nye issuene
  først ved ny pipeline-kjøring (deterministiske id-er ⇒ resolusjoner forblir koblet).
- Naturlig neste steg (fase 3): apply-laget for `enter_data`/`incorporate_subrecipe` med deterministisk
  tall-krysssjekk, slik at admin kan LØSE (ikke bare kvittere ut) de nye datahullene.
