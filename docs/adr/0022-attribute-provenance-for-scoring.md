# ADR 0022: Attributt-provenance for skåring og publisering (plan)

- Status: Akseptert
- Dato: 2026-06-07

## Kontekst

Skåringslaget (`@etisk-mat/scoring`) beregner i dag på faktatall som ikke alle har
sporbar opprinnelse:

- `Ingredient.densityGramPerMl` og `Ingredient.gramPerPiece` er **bare skalarer** på
  entiteten, uten egen kilde/confidence. Masselaget (`mass.ts`) og `stk`-omregningen
  (ADR 0006) hviler på dem.
- Næringsverdier kommer fra `EvidenceItem` (per 100 g), som allerede **bærer** `source`
  (`SourceMetadata`) + `confidence` + `valueBasis`. Provenance er altså iboende for disse,
  men kilden er ikke nødvendigvis **godkjent** (`SourceRecord.approvalStatus = approved`,
  ADR 0008).

`AttributeProvenance` (ADR 0007) finnes som kontrakt, men er **ikke tatt i bruk** for noen
eksisterende faktatall. Før vi kan publisere skårer/mengder som **reelle** (ikke
`isExampleData`), må vi avklare hvilke attributter som trenger provenance, og hvordan en
publiseringsgate senere skal kreve det. Dette notatet legger planen FØR vi håndhever noe.

## Hva dette IKKE er

- Ingen endring av skåringslogikk, repository-logikk, DB eller domenemodeller.
- Ingen runtime-håndheving ennå. Ingen reelle kilder/data, ingen innhenting, ingen UI/auth.
- Et konseptuelt + teknisk veikart, ikke en implementasjon.

## 1. Hvilke attributter trenger `AttributeProvenance` før publisering

| Attributt | I dag | Trenger provenance fordi |
| --- | --- | --- |
| `Ingredient.densityGramPerMl` | bar skalar, ingen kilde | bestemmer `ml`→`g`-masse i alle massevektede skårer/mengder |
| `Ingredient.gramPerPiece` | bar skalar, ingen kilde | bestemmer `stk`→`g` (ADR 0006); påvirker mengde og masse |
| `RecipeIngredient.canonicalQuantity` for `stk`-linjer med `canonicalUnit: "g"` | asserted grammasse på oppskriftslinjen, **ikke validert** (`stk` hopper over konsistenssjekken, ADR 0006) | en `stk`-linje kan løses til `g` UTEN `gramPerPiece` ved å oppgi kanonisk masse direkte – da har selve `stk`→`g`-omregningen ingen kilde (for `canonicalUnit: "ml"` går massen via `densityGramPerMl` over) |
| Næringsverdi (`EvidenceItem.value`, per 100 g) | har `source` + `confidence` inline | provenance finnes, men kilden må være **godkjent** før publisering |
| Fremtidige faktatall: pris (`nok`), miljø (`kg_co2e`/`l_water`/`m2_land`), velferdsindikatorer | finnes ikke / placeholder | samme krav når de innføres |

Skillet er viktig: `EvidenceItem`-baserte fakta har **iboende** provenance (kilde på
beviset), mens `densityGramPerMl`/`gramPerPiece` er **bare tall** og trenger en eksplisitt
`AttributeProvenance`-post for å bli sporbare i det hele tatt.

**`stk`-linjer kan løses uten `gramPerPiece` (ADR 0006), og alle veier må dekkes.** Enten via
`Ingredient.gramPerPiece` (over), eller ved at oppskriftslinjen oppgir `canonicalQuantity` direkte.
For `stk` hopper `RecipeIngredient`-konsistenssjekken bevisst over validering, så den oppgitte
kanoniske mengden er *asserted* uten attributt-provenance. Hva som kreves avhenger av `canonicalUnit`:

- `canonicalUnit: "g"` → `canonicalQuantity` er en asserted **grammasse**; masselaget bruker den
  direkte uten tetthet. Den må behandles som et faktatall – dekket av provenance (f.eks.
  `AttributeProvenance` med `subjectType: recipe`,
  `attribute: "ingredients[i].canonicalQuantity"`), ellers **ikke-publiserbar**.
- `canonicalUnit: "ml"` → `canonicalQuantity` er et asserted **volum**; masse = `volum ×
  densityGramPerMl`, så publisert masse krever **`densityGramPerMl`-provenance** (raden over). I
  tillegg er selve «antall `stk` → volum»-påstanden et faktatall.

En dekningshjelper må derfor aldri regne en `stk`-linje som «allerede løst, derfor publiserbar» bare
fordi `canonicalUnit` er satt – den må sjekke provenance for det relevante faktatallet (grammasse
eller tetthet) per `canonicalUnit`.

## 2. Tre beregnings-/visningsmoduser

1. **Intern/test/eksempel:** skåring kjører på fixture-/eksempeldata. Output merkes
   `isExampleData: true`, lav confidence. Ingen provenance-krav. Dette er dagens v1-tilstand.
2. **Publiserbar beregning:** skåring kjører på reelle data der ALLE inngående faktatall har
   dekkende provenance (godkjent kilde/bevis). Først her kan `isExampleData: false` +
   `status: published` være lov.
3. **Visning til bruker:** kun mode 2-output vises som reelle tall. Mode 1-output kan vises,
   men alltid tydelig merket som eksempel.

Publiseringsgaten ligger mellom mode 2 og 3 og styres av `status`/`isExampleData`, ikke av
skåringsfunksjonen selv.

## 3. Foreslått policy

- **Skåringsfunksjoner forblir provenance-agnostiske.** De beregner på tilgjengelige data og
  kaster ikke ved manglende provenance (samme robusthet som masselaget har i dag). Det holder
  dem deterministiske og enkle å teste.
- **Et publiseringslag (senere) krever provenance.** Før en `Score`/næringsmengde kan merkes
  `published` / `isExampleData: false`, sjekker laget at hvert inngående faktatall har
  `AttributeProvenance` (og, for `EvidenceItem`, at kilden er godkjent).
- **Manglende provenance → gradert respons, ikke krasj.** Avhengig av kontekst:
  - manglende provenance på et nødvendig faktatall **blokkerer publisering** (kan ikke bli
    `published`), ELLER
  - resultatet beholdes som `isExampleData: true` / lav confidence / tydelig `caveat`.

  Intern visning (mode 1) tåler hull; publisert visning (mode 3) gjør det ikke.

## 4. Hvordan `AttributeProvenance` kobles (per attributt)

`AttributeProvenance` (ADR 0007) er allerede per-attributt, ikke per-entitet:

- `subjectType` + `subjectId` → entiteten (f.eks. `ingredient` + ingrediens-id).
- `attribute` → attributtsti, f.eks. `"densityGramPerMl"`, `"gramPerPiece"`,
  `"nutrition.g_salt.per_100g"`.
- `evidenceIds` → `EvidenceItem.id` (f.eks. beviset som fastsetter en næringsverdi).
- `sourceIds` → kilder direkte når eget `EvidenceItem` ikke brukes; `SourceMetadata.sourceRecordId`
  knytter videre til kilderegisteret (ADR 0008).
- `confidence` → påkrevd. `value`/`valueUnit` valgfritt for å feste selve tallet.

Eksempler:

- `ingredient.densityGramPerMl` → én `AttributeProvenance` med `attribute: "densityGramPerMl"`,
  `value`, `valueUnit: "g/ml"`, og `sourceIds`/`evidenceIds`.
- `ingredient.gramPerPiece` → tilsvarende med `attribute: "gramPerPiece"`.
- næringsverdi → `attribute: "nutrition.g_salt.per_100g"`, `evidenceIds: [<EvidenceItem.id>]`.
  Beviset bærer allerede kilden; `AttributeProvenance` gjør koblingen attributt→bevis eksplisitt.

Domenet støtter dette allerede (`evidenceIds`/`sourceIds` finnes på modellen); ingen
modellendring trengs for å begynne å feste poster — bare faktisk bruk.

## 5. Krav til en senere implementering

Når provenance skal håndheves (egen, senere fase):

- **Dekningshjelper:** en ren funksjon (i `@etisk-mat/scoring` eller et eget publiseringslag)
  som tar en skåring-input (f.eks. `RecipeNutrientsInput` / `RecipeHealthScoreInput`) +
  tilgjengelige `AttributeProvenance`-poster og rapporterer **strukturert** dekning: hvilke
  faktatall har/mangler provenance, samlet dekningsgrad og et `publishable`-flagg. Samme
  «kast ikke, rapportér»-mønster som masselaget.
- **Tester:** komplett provenance → `publishable: true`; manglende provenance på ett nødvendig
  attributt → `publishable: false` som peker på det manglende attributtet; en `stk`-linje med
  `canonicalUnit: "g"` løst via eksplisitt `canonicalQuantity` uten provenance → `publishable: false`
  (ikke regnet som «allerede løst»); en `stk`-linje med `canonicalUnit: "ml"` uten
  `densityGramPerMl`-provenance → `publishable: false`; eksempeldata forblir `isExampleData`.
- **Sikkerhet:** all provenance-/publiseringslogikk er server-side. Ingen service-role-nøkkel
  eller direkte DB-tilgang i klient/browser (jf. RLS server-only, ADR 0012). Klienten ser bare
  ferdig gatet output.
- **Publiseringsgate:** data vises som reelle (ikke `isExampleData`) først etter at gaten har
  bekreftet provenance-dekning. `status: published` forblir den endelige porten (håndheves
  allerede i `Recipe`/`Ingredient`).

## Beslutning

Vedta planen over som retning. `AttributeProvenance` er mekanismen for å gjøre
`densityGramPerMl`, `gramPerPiece` og næringsverdier sporbare per attributt.
Skåringsfunksjoner forblir agnostiske; et **senere** publiseringslag håndhever dekning. Ingen
kode-, DB- eller domeneendring i denne omgang.

## Konsekvenser

- Klart skille mellom «kan beregnes» (alltid) og «kan publiseres» (krever provenance).
- En konkret, testbar definisjon av hva dekningshjelper og publiseringsgate må gjøre, før de
  bygges.
- Ingen risiko nå (ren dokumentasjon); ingen eksisterende data brytes.

## Alternativer vurdert

- **Håndheve provenance direkte i skåringsfunksjonene:** forkastet – gjør dem
  ikke-deterministiske og vanskeligere å teste, og blander beregning med publiseringspolicy.
- **Provenance-felter per attributt på hver entitet:** forkastet allerede i ADR 0007
  (felteksplosjon); `AttributeProvenance` er den valgte mekanismen.
- **Stole kun på `EvidenceItem.source`:** utilstrekkelig for bare skalarer som
  `densityGramPerMl`/`gramPerPiece`, som ikke har et `EvidenceItem`.
