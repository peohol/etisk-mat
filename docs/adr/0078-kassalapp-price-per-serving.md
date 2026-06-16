# ADR 0078: Kr per porsjon-estimat fra Kassalapp (pris som faktatall, ikke skår)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0036 (nytelse/hedonisme skåres bevisst ikke), ADR 0051 (kildepolicy), ADR 0055
  (kilderegisteret), ADR 0073/0074/0077 (innhentingsmønsteret), ADR 0060 (masse fra porsjoner).
- **Oppdatering 2026-06-15:** `src-kassalapp` er hevet fra `allowedUse: restricted` til
  `allowedUse: full` (for `price`) fordi repo-eier behandler prosjektet som ikke-kommersielt.
  Det ikke-kommersielle forbeholdet i punkt 1 under gjelder fortsatt: gratis-tilgangen tillater ikke
  kommersiell bruk, og `allowedUse` må revurderes (betalt tilgang) før en eventuell kommersialisering.
  Se `docs/source-policy/reviews/kassalapp.md`.

## Kontekst

Repo-eier vil ha pris som et **faktatall – et estimat på kr per porsjon – uten noen vurdering av
«dyrt/billig»**. Altså IKKE en normalisert 0–100-prisskår med kategorier. Dette er i samme ånd som
ADR 0036 (vi skårer ikke nytelse): pris presenteres nøytralt, ikke moraliserende.

Prisformelen finnes allerede: `estimateRecipePricePerServing` (`@etisk-mat/scoring`,
`recipePrice.ts`) summerer konkret NOK fra `price`-`EvidenceItem` (per_kg), vektet etter LØST masse
(masselaget, ADR 0060), delt på porsjoner – eksplisitt «ikke en skår». Det som manglet var
**prisdata**.

SSB (ADR 0077) gir prisUTVIKLING (indeks), ikke kroner. Repo-eier har derfor skaffet en API-nøkkel
til **Kassalapp** (kassal.app) – et norsk dagligvare-/pris-API med faktiske butikkpriser per produkt.
Gratis-tilgangen er tiltenkt hobby-/ikke-kommersiell bruk; prosjektet er i dag et hobbyprosjekt.

## Beslutning

### 1. Kassalapp godkjent for `price`, men `allowedUse: restricted` (ikke-kommersiell)

Ny kilde `src-kassalapp` i registeret: `approvalStatus: approved`, `allowedUse: restricted`,
`allowedForDimensions: ["price"]`. `approved` fordi repo-eier har besluttet å bruke den; `restricted`
fordi gratis-tilgangen ikke tillater kommersiell bruk. Konsekvens: prisbevis er IKKE «publiserbart for
full bruk» (`assessEvidenceSourceApproval` krever `full`), men prisformelen gater ikke på kilde, så
kr/porsjon-estimatet beregnes likevel. Attribusjon (Kassalapp) kreves der pris vises. **Før en evt.
kommersiell lansering: oppgrader til betalt tilgang og revurder `allowedUse`.** Review-doc:
`docs/source-policy/reviews/kassalapp.md`.

### 2. Tynt, nøkkel-gated klientlag; resten rent og offline

`@etisk-mat/public-data/kassalapp`:
- `api.ts` – eneste nettverkslag: Bearer-token fra `KASSALAPP_API_TOKEN`, `searchProducts`/
  `productsByEan`, lett-validert produkt (Zod `passthrough`/`safeParse`). Uten nøkkel kastes
  `MissingKassalappKeyError` (ingen kall, fabrikkerer aldri priser).
- `price.ts` – ren `productToPricePerKg`: normaliserer pakkepris + pakkestørrelse til **NOK/kg**.
  Vektvarer direkte; volum via tetthet (`densityGramPerMl`); stykk via `gramPerPiece`. Mangler
  tettheten/gram-per-stykk, returneres en `reason` (gjetter ikke).
- `evidence.ts` – `buildKassalappPriceEvidence`: bygger et validert `price`-`EvidenceItem`
  (nok, per_kg, subjekt = ingrediens, kilde = Kassalapp) som mates rett inn i `estimateRecipePricePerServing`.
- `scripts/acquire.ts` – CLI; uten nøkkel/egress forklarer den hva som mangler og avslutter rent.

### 3. To forutsetninger er repo-eier-/miljøhandlinger (live henting)

1. `kassal.app` må legges i kjøremiljøets **egress-allowlist** (svarer ellers «host not in allowlist»).
2. **`KASSALAPP_API_TOKEN`** må settes i miljøet (hemmelighet; aldri i repoet).

Inntil begge er på plass hentes ingen priser; koden feiler trygt og forklarende. Produkt-feltnavnene
er basert på Kassalapps dokumenterte API og bør **bekreftes ved første live henting** (skjemaet er
tolerant: `passthrough` + `safeParse`).

## Konsekvenser

- Plattformen får et **kr/porsjon-estimat fra faktiske norske butikkpriser** så snart egress + nøkkel
  er på plass – nøytralt faktatall, ingen «dyrt/billig»-vurdering (ADR 0036-ånd).
- Ingen domeneendring: pris bæres som `EvidenceItem` (nok/per_kg) og konsumeres av den eksisterende
  formelen. Ingen ny `Score`, ingen terskler, ingen kategorier.
- 12 nye tester (ren NOK/kg-omregning for vekt/volum/stykk; bevisbygging; ende-til-ende gjennom
  `estimateRecipePricePerServing`; nøkkel-gating med injisert fetch). Ingen nettverkskall i CI.
- GJENSTÅR: (a) repo-eier legger kassal.app i egress + setter `KASSALAPP_API_TOKEN`; (b) bekreft
  produkt-feltnavn ved første live henting; (c) ingrediens→produkt-mapping i skala (foretrekk
  råvare/representativt produkt, som matvare-matcheren) + committet prisliste; (d) vis «≈ X kr per
  porsjon» på oppskriftssidene med Kassalapp-attribusjon; (e) ev. bruk SSBs prisindeks til å holde
  cachede priser ferske mellom hentinger.
