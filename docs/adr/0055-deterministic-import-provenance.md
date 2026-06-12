# ADR 0055: Deterministisk provenance i oppskriftsimporten og delt kilderegister

- Status: Akseptert
- Dato: 2026-06-12
- Relatert: ADR 0051 (kontrollert oppskrifts-crawling), ADR 0052 (oppskriftspipelinen),
  ADR 0053 (Routine-kjøring), `docs/source-policy/source-approval-policy.md`

## Kontekst

I den første Routine-importen (lasagne, PR #146) skrev standardiseringsagenten selv
`source`-blokken i oppskriftsutkastet. Resultatet var tre avvik fra kilderegisteret for
`src-etisk-mat-egne-oppskrifter`:

- `retrievalMethod: "file_import"` – registeret tillater kun `manual` (fanget av Codex som P2;
  kostet en full omkjøring av pipelinen og en force-push),
- `sourceType: "other"` – registeret sier `manual_entry`,
- `reliabilityTier: "unknown"` – registeret sier `high`.

Felles for alle tre: dette er **mekaniske fakta** som allerede står i kilderegisteret og på
kandidaten. Å la en modell gjette dem er bortkastede tokens og en stående feilkilde – hver
gjettefeil koster en review-runde og en omkjøring.

I tillegg lå kilderegisteret (`sourceRecords` m.m.) i `apps/web/src/data/sources.ts`, der
worker-pipelinen ikke kan nå det uten å importere fra en app.

## Beslutning

### 1. Kilderegisteret flyttes til en delt pakke: `packages/sources`

`@etisk-mat/sources` eier nå `sourceRecords`, `sourceAssessments`, `assessedSources`,
`APPROVED_REAL_SOURCE_IDS`, `isApprovedForFullUse` og nye `findSourceRecord`. Web-appen og
worker-pipelinen importerer samme register – én kilde til sannhet for kildepolicy.
(Innholdet er uendret; bare flyttet.)

### 2. Deterministisk kildepolicy-gate ved `pipeline start` (ADR 0051)

`recipeImportPolicyViolation` håndhever før noe arbeid gjøres: kilden må finnes i registeret,
være `approved` + `allowedUse: full` + godkjent for `recipe`, tillate `manual` henting
(fil-innboksen ER manuell registrering), og kandidat-URL-en må ligge på registeroppføringens
domene. Avvises kilden, ligger innboks-fila urørt igjen. Samme sjekk kjøres igjen i
standardiseringssteget (defense-in-depth, dekker også den prosess-interne løypa).

### 3. `source`-blokken settes deterministisk – aldri av modellen

Standardiseringssteget pakker modellklienten (`withDeterministicProvenance` i
`apps/worker/src/pipeline/steps.ts`): agentens JSON-svar beholdes, men `source` bygges alltid om
fra kandidaten + registeret:

| Felt | Kilde |
| --- | --- |
| `id` | `srcmeta-<oppskrifts-id uten "recipe-">` (deterministisk) |
| `sourceRecordId`, `url` | kandidaten |
| `title` | kandidatens `sourceTitle` (satt fra ekstraksjonen) |
| `retrievedAt` | kandidatens `discoveredAt` |
| `retrievalMethod` | konstant `manual` (fil-innboksen, ADR 0053) |
| `sourceType`, `reliabilityTier`, `publisher`, `license` | registeroppføringen |

`createdAt`/`updatedAt` settes alltid til pipelinens klokke – modell-leverte tidsstempler
overlever heller ikke (Codex-P2 i review). Valideringen mot `Recipe`-skjemaet skjer som før i
`runAgent`; agentens rå svar ligger fortsatt uendret i `work/<id>/standardize.response.json`
(ærlig provenance for hva modellen faktisk svarte).

### 4. Prompt `recipe-standardization@0.6.0`

Prompten ber nå agenten **utelate** `source`, `createdAt` og `updatedAt` («settes deterministisk
av pipelinen og overstyres uansett»). Det sparer output-tokens per oppskrift og fjerner hele
feilklassen. Gamle svar med `source` fungerer fortsatt – feltene overstyres.

Lasagne-utkastet fra PR #146 er korrigert i samme endring (sourceType/reliabilityTier/
retrievedAt + publisher/license), slik at det matcher det den nye koden ville produsert.

## Konsekvenser

- Ingen flere review-runder på mekaniske provenance-felter: de kan ikke bli feil, uansett hva
  modellen svarer. Regresjonstest for nøyaktig P2-tilfellet ligger i `pipelineCli.test.ts`.
- Importagentens svar blir kortere (færre tokens per kandidat), og runbooken er uendret –
  Routinen leser fortsatt bare prompt-filene.
- Kildepolicyen håndheves nå deterministisk ved import-inngangen, ikke først ved publisering.
- `reliabilityTier` speiler registeret ved import; den helhetlige tillitsvurderingen per
  oppskrift skjer fortsatt i vurderingshalvdelen (ADR 0052).
- Tester injiserer registeret (`sourceRecords` på portene/CLI-io) – fixtures holdes utenfor det
  reelle registeret.

## Alternativer vurdert

- **Kun validere agentens provenance (avvise ved avvik):** fanger feilen, men koster fortsatt en
  omkjøringsrunde per gjettefeil. Overstyring er idempotent og gratis.
- **Sende registerfeltene inn via innboks-elementet:** duplisering av registeret med nye
  avskriftsfeil; registeret er kilden til sannhet.
- **La worker importere fra `apps/web`:** apper skal ikke importere fra apper.
