# ADR 0113: Fase 3 (del 2) – `enter_data`: admin fyller datahull med kildebelagt bevis

- Status: Akseptert
- Dato: 2026-06-26
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3); ADR 0102/0103 (review-
  modell + apply-lag), ADR 0111 (manglende-data-deteksjoner), ADR 0112 (`edit_steps`), ADR 0101
  (deterministisk tall-kryssjekk), ADR 0057/0069/0075 (deterministiske bevislag), ADR 0010 (evidence-
  enheter). CLAUDE.md-prinsipp 1 (ingen vurdering uten kilde), 3 (Zod-validering), 9 (deterministiske tall).

## Kontekst

Fase 2 (ADR 0111) får review-laget til å OPPDAGE datahull (`missing_environment`/`missing_price`/
`missing_welfare`/`missing_nutrition`), men admin kunne ikke LØSE dem. `enter_data` lar admin fylle
hullet med et tall fra en kilde. To ikke-forhandlelige krav: beviset må være KILDEBELAGT (prinsipp 1),
og tallet skal ikke stoles blindt på (prinsipp 9 / ADR 0101 – gråsonen der et menneske/agent overfører
et tall fra fritekst til strukturert data).

## Beslutning

Effektuer `enter_data` deterministisk i apply-laget, med kildebelagt bevis + ADR 0101-kryssjekk:

1. **Domene** (`enteredEvidence.ts`):
   - `dimensionForValueUnit(unit)` mapper en `EvidenceValueUnit` til skåringsdimensjonen den hører til.
   - `crossCheckEnteredNumber(freeText, value)` re-parser tall fra admins rå kildeutdrag (deterministisk,
     ADR 0101-stil: norsk komma/punktum-desimal, tvetydig tusenskille tolket begge veier) og sjekker at
     `value` gjenfinnes (tett toleranse). Ren funksjon, ingen LLM.
   - `buildEnteredEvidence(input, ctx)` bygger et validert, kildebelagt `EvidenceItem` (kilde
     `manual_entry`, deterministisk id pr. ingrediens+enhet+grunnlag ⇒ idempotent), med en tydelig
     caveat i `notes` når kryssjekken ikke matchet.
   - `allowedBasesForValueUnit(unit)` håndhever at `valueBasis` er ett skåringslaget FAKTISK konsumerer
     (næring per_100g, miljø-LCA per_kg/per_100g, `biodiversity_risk`/`wq_*` absolutt, pris per_kg/
     per_100g) – ellers ville hullet markeres løst uten at skåren faktisk fikk tallet.
2. **Apply-lag** (`planReviewResolutions`): `enter_data` bygger beviset fra resolusjonens
   `freeText` + `structuredPayload` (`value`/`valueUnit`/`valueBasis`/`sourceTitle`/valgfri
   `sourceUrl`/`claim`/`confidence`), kjører kryssjekken, og legger beviset i `plan.evidenceToWrite`.
   Kilde-URL låses til http(s) via den delte `isHttpUrl` (samme sikring som ADR 0110). Ugyldige felter
   hoppes over med en grunn.
3. **Persistens** (`fileStores`): nytt skrivbart lag `admin-evidence/<ingredientId>.json` (`saveAdminEvidence`
   upserter på id). `ingredientId` valideres som et trygt fil-navnsegment (ingen sti-separatorer) før det
   brukes i en sti – så en crafted id ikke kan skrive/lese utenfor katalogen (sti-traversering). Bevis-
   oppslagene (`nutritionFor`/`environmentFor`/`welfareFor`/`priceFor`) UNION-er nå inn admin-bevis for
   samme ingrediens+dimensjon (filtrert på subjectType/subjectId), så et fylt hull faktisk teller i
   skåringen ved neste kjøring. Apply-CLI-et persisterer `plan.evidenceToWrite` og rapporterer
   kryssjekk-advarsler. Et nytt bevis setter `requeue` ⇒ kandidaten re-skåres mot det fylte hullet før
   den kan publiseres (ellers ville `apply-recipe-reviews` publisert skårer beregnet FØR beviset).
4. **Web-visning**: `sync:recipes` baker admin-bevisene inn i det publiserte bundlet, og
   `pipelineRecipeView` union-er dem inn i bevis-oppslaget – så et fylt hull faktisk teller i
   web-skåringen/faktaradene (ikke bare i worker-pipelinen). Uten dette ville appen vist hullet som
   uendret (Codex P1).

### Varsle, ikke hard-stoppe (kryssjekken)

Et avvik mellom admins tall og kildeutdraget gir en ikke-blokkerende ADVARSEL (i `notes` + apply-
utfallet), ikke en hard stopp. Begrunnelse: legitim enhetsomregning (f.eks. 250 g/100 g → 2,5 kg/kg)
ville ellers blokkeres. Kryssjekken fanger typo/feilavlesning (10×-feil o.l.) og løfter dem for admin –
i tråd med ADR 0101s «varsle/stopp» og bevisst konservative falsk-positiv-profil.

## Konsekvenser

- Admin kan nå fylle miljø/pris/velferd/nærings-hull med kildebelagte, validerte, deterministisk
  kryssjekkede tall – som lukker hullet i skåringen ved neste kjøring.
- Nytt skrivbart bevis-lag i fil-pipelinen (konsistent med at apply-CLI-et skriver korrigerte oppskrifter
  til filer; Supabase-synk skjer via eksisterende flyt). 15 nye tester (domene + apply + e2e CLI).
- **Gjenstår (fase 3, del 3):** admin-UI-skjema for `enter_data` (felt for tall/enhet/grunnlag/kilde +
  kildeutdrag) som tilbyr handlingen i review-flaten; `incorporate_subrecipe` (underoppskrift → ny
  kandidat) og `borrow_data`.
