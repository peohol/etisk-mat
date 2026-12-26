# ADR 0160: Vurderingssiden som ferdig oppskrift, trekkspill-beslutningskort og beskjeder til agentene

- Status: Vedtatt; beslutningskortene er erstattet av ADR 20261226-14sp
- Dato: 2026-07-03
- Bygger på: ADR 0082 (review-beslutning), 0102/0103 (review-issues/resolusjoner), 0122 (audit/angre),
  0148 (blokker-bevisst overstyring), 0149 (effekt-forhåndsvisning), 0152 (admin på innholdssidene),
  0158 (hendelse-trigger med utfall).

## Kontekst

Siden for å vurdere én oppskriftskandidat (`/admin/pipeline/[candidateId]`) var bygget som et teknisk
skjema: oppskriften som rå tekstlister, en flat liste av problem-skjemaer (alle åpne samtidig), en
egen «Beslutningshistorikk»-seksjon, og ingen måte å se hvordan oppskriften faktisk ville se ut for
besøkende. Repo-eier ba om en redesign der:

1. oppskriften vises øverst **slik den vil se ut på den ferdige oppskriftssiden**, med de samme
   redigeringsfunksjonene som publiserte oppskrifter har (ADR 0152);
2. problemene vises som **trekkspill-kort** (ett åpent om gangen, åpnet kort scrolles til midten,
   røde blokkere øverst, gule advarsler under, første problem åpent fra start);
3. et lagret kort **lukkes og blir grønt** og viser hva som skjer videre; et grønt kort kan
   **gjenåpnes for redigering** med forrige input ferdig utfylt (ikke en nullstillende angre-knapp);
4. hvert kort har et tydelig **fritekstfelt med beskjed til neste kjøring** – som må nå agentene,
   og som skal kunne stå alene som beslutning;
5. noen beslutninger skal **oppdatere oppskriftsvisningen umiddelbart**;
6. re-kjøring skal bekreftes **eksplisitt med synlig utfall**, ikke skje som stille automatikk.

All eksisterende backend-logikk skulle beholdes: resolusjoner i Supabase, `apply-review-issues`
effektuerer ved neste kjøring, publiseringsgate (ADR 0082/0148), forhåndsvisning (ADR 0149),
audit/angre (ADR 0122).

## Beslutning

### 1. Oppskriften vises med den ekte oppskriftsside-visningen

Siden bygger kandidatens visning med nøyaktig samme komponenter som den publiserte oppskriftssiden:
`pipelineRecipeView` (skårer/næring/pris beregnes deterministisk, som på live-siden) rendret av
`RecipeDetail` i en ny `adminPreview`-modus (skjuler kun navigasjonen ut av vurderingen: tilbakelenke
og «Start veiledning», som krever publisert side). Grunnlaget er:

```
fil-oppskriften
  → + lagrede beslutninger (planReviewResolutions – SAMME planlegger som worker-apply, ADR 0149;
      enter_data-bevis injiseres i skåringen som i effekt-forhåndsvisningen)
  → + admin-overlegget (recipe_overrides, ADR 0152) anvendt sist
```

Slik oppdateres visningen umiddelbart når en beslutning lagres (punkt 5), selv om selve fila først
endres ved neste pipeline-kjøring – og «det du ser er det som publiseres», siden live-lesestien
anvender det samme overlegget etter publisering. Kandidater med ingredienser utenfor
referansekorpuset degraderer ærlig til en forenklet tekstvisning.

### 2. Admin-redigering gjenbrukes for kandidater (`RecipeAdminTarget`)

Redigeringsflaten fra ADR 0152 (`RecipeAdminEditor`) monteres på vurderingssiden med et nytt
`target: { kind: "candidate", candidateId }`. Lagring bruker samme `recipe_overrides`-mekanisme
(nøklet på oppskriftens id) med samme audit og angre – overlegget leses ved visning både på
vurderingssiden nå og på oppskriftssiden etter publisering, så redigeringen «følger med» gjennom
publiseringen uten egen migrering. Kandidat-modusen slår av det som forutsetter en publisert
DB-oppskrift: byttealternativer, «helt ny ingrediens»-agentsporet (ukjente ingredienser håndteres av
problemkortene: velg match / legg inn data) og skjul/vis/slett.

Avgrensning (dokumentert her bevisst): overlegget endrer **visningen**, ikke pipeline-fila – røde
kort (blokkere) må fortsatt løses via kortene, som er den eneste stien som retter selve fila ved
neste kjøring. Editoren nekter allerede å redigere mengder på linjer med uspesifisert mengde, så de
to sporene overlapper i praksis ikke.

### 3. Problemkort som koordinert trekkspill

Ny `IssueAccordion` (klient): native `<details>` per kort med samme grid-animasjon som
`AnimatedDetails`, men koordinert – å åpne ett kort lukker de andre, og det åpnede kortet scrolles
til vertikal midtstilling. Fargen bærer tilstanden (rød = må løses, gul = bør sjekkes, grønn =
avgjort), blokkere sorteres øverst (stabilt), og første uavgjorte kort er åpent fra start.
`initialOpenId` styres av serveren: etter lagring flytter trekkspillet seg automatisk til neste
uavgjorte kort; etter gjenåpning til det gjenåpnede kortet. Siden Next dropper `#anker` ved
server-action-redirect, ruller en liten klientkomponent (`ScrollToSection`) til seksjonen der
handlingen skjedde, så tilbakemeldingsbanneret alltid er synlig.

Grønne kort viser beslutningen i klartekst (hva som ble lagt inn + «hva skjer videre», rene
funksjoner i `review-decision-summary.ts`) og har en tydelig «Gjenåpne og rediger»-knapp: mekanisk
er det `undoIssueResolution` (ADR 0122 – resolusjonen slettes, audit-hendelse `undone` føres), men
skjemaet forhåndsutfylles fra siste `applied`-hendelse i audit-loggen, så admin redigerer videre i
stedet for å starte på nytt. «Beslutningshistorikk»-seksjonen er fjernet fra siden – audit-loggen
består uendret i Supabase og driver nå forhåndsutfyllingen.

### 4. Beskjeder til agentene (fritekst-instrukser som faktisk konsumeres)

Resolusjonens `notes`-felt er omdøpt i UI-et til **«Beskjed til systemet»** og wiret helt fram til
agentene – før denne ADR-en ble `notes` lagret, men aldri lest av noe nedstrøms:

- `apply-review-issues` materialiserer beskjedene per kandidat som et nytt fil-artefakt
  `data/pipeline/instructions/<candidateId>.json` (`ReviewAgentInstruction` i domenet, med
  issue-etiketten som kontekst). Tom liste sletter artefaktet, så utdaterte beskjeder ikke henger
  igjen; foreldede resolusjoner (issue finnes ikke lenger) faller bort av seg selv.
- Veiledede steg/utstyr-prompten (`guided-step-generation@0.7.0`) får en egen seksjon «Beskjeder fra
  redaksjonen (FØLG DISSE)»; skeptikerens evidenspakke får beskjedene med instruks om å kontrollere
  at de er fulgt. Beskjedene er VEILEDNING for tolkningsstegene – numeriske fakta hentes fortsatt
  kun deterministisk (CLAUDE.md prinsipp 9).
- «Kun beskjed» som beslutning: admin velger «La systemet ordne det» (requeue) + skriver beskjeden –
  kortet blir grønt, og apply-laget re-inntar kandidaten med beskjeden vedlagt.

### 5. «Send til ny kjøring» – eksplisitt, med ærlig utfall

En egen seksjon oppsummerer lagrede beslutninger og har én knapp: «Send til ny kjøring nå», som
varsler Routinens API-trigger via `triggerPipelineRun` (ADR 0158-kontrakten) og viser utfallet i
klartekst (varslet / ikke slått på i miljøet / kom ikke fram – tidsplanen tar den uansett).
Den «dype» varianten (holde re-kjøring tilbake til admin bekrefter, dvs. endre `apply-review-issues`)
ble bevisst IKKE valgt: beslutningene er trygt lagret uansett, tidsplan-kjøringen er robust fallback,
og eksplisitt varsling + ærlig feedback dekker repo-eiers behov uten å innføre en ny ventetilstand i
pipelinen.

## Konsekvenser

- `guided-step-generation` bumpes til 0.7.0 (inkluderer også R8-presiseringen fra PR #470, som ikke
  bumpet versjonen).
- Nytt pipeline-artefakt `instructions/` (i `PIPELINE_SUBDIRS`), ny valgfri store-port
  `adminInstructions` i `PipelineStores`.
- `RecipeAdminData` bærer nå `target`; `saveRecipeAdminEdits` har en kandidat-gren som leser basis
  fra fil-køen og revaliderer vurderingssiden.
- Per-handling-hintet og «Hva skjer videre?»-boksen fra PR #470 er erstattet av tilsvarende feedback
  integrert i kortene (handlingshint under valget + «hva skjer videre» på grønne kort).
- Vurderingssiden viser ikke lenger egne seksjoner for skårer/forklaring/oppskrift-som-tekst:
  skårene og oppskriften bor i den ekte visningen øverst; systemets samlede vurdering
  (forklaring + skeptiker-krav) ligger i en sammenleggbar bakgrunnsseksjon under kortene.
