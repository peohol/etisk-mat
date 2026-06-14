# ADR 0079: Live prisinnhenting fra Kassalapp (mapping, snapshot og kr/porsjon på oppskriftssidene)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0078 (kr/porsjon-estimat fra Kassalapp – pris som faktatall, ikke skår), ADR 0036
  (nytelse/hedonisme skåres bevisst ikke), ADR 0051 (kildepolicy), ADR 0055 (kilderegisteret),
  ADR 0060 (masse fra porsjoner), ADR 0069/0077 (innhentingsmønsteret).

## Kontekst

ADR 0078 etablerte prisformelen (`estimateRecipePricePerServing`), det nøkkel-gatede klientlaget og
kilden `src-kassalapp` (`approved` + `allowedUse: restricted`). Den listet «GJENSTÅR»: (b) bekrefte
produkt-feltnavn live, (c) ingrediens→produkt-mapping i skala + committet prisliste, (d) vise
«≈ X kr per porsjon». Repo-eier har nå lagt `kassal.app` i egress-allowlisten og satt
`KASSALAPP_API_TOKEN`. Denne ADR-en dokumenterer den faktiske live-innhentingen.

## Beslutning

### 1. Skjemaet bekreftet mot virkeligheten – ett reelt avvik

Live svar stemmer med det tolerante skjemaet: `current_price` er et tall i søk og `{ price, … }` ved
EAN-oppslag; `weight`/`weight_unit`, `store.name` og `products`-wrapperen er som antatt. **Avvik:**
`weight`/`weight_unit` er ofte `null`, og pakkestørrelsen står i NAVNET («Hvetemel 1kg», «… 2000g»).
Lagt til `parseWeightFromName` + `resolveProductWeight` (`price.ts`): foretrekker de strukturerte
feltene, faller tilbake på en KONSERVATIV navn-tolkning (enkelt størrelses-token eller «N x M enhet»;
brøk som «1/2kg» avvises i stedet for å gjettes feil). Gjetter aldri – uten utvetydig størrelse
hoppes produktet over.

### 2. Kuratert, pinnet ingrediens→produkt-mapping (ingen gjetting)

`ingredientMap.ts` pinner ett representativt RÅVARE-/basisprodukt per ingrediens (EAN + søke-fallback +
navnefilter + begrunnelse), valgt manuelt etter inspeksjon av reelle treff – samme disiplin som
Matvaretabellens `matchFood`. Tetthet/gram-per-stykk hentes fra Matvaretabellen-ingrediensen (én kilde
til sannhet), ikke fra mappingen. Bevisst utelatt: `ing-vann` (gratis) og `ing-mvt-miso` (paste finnes
i katalogen, men uten prisdata – ingen pris fabrikkeres; dekningen blir ærlig lavere).

### 3. Committet snapshot + deterministisk valg

`scripts/acquirePriceList.ts` slår opp hver ingrediens via pinnet EAN (fallback: søk + navnefilter),
regner om til NOK/kg og velger DETERMINISTISK laveste gyldige pris (beste tilgjengelige), rate-limit-
vennlig (~55 req/min < 60/min på gratis-tier). Resultatet committes som snapshot
(`fixtures/kassalapp-price-selection.json`). `priceList.ts` validerer snapshotet (Zod) og bygger
`price`-`EvidenceItem`-er (`kassalappPriceEvidenceByIngredientId`). Ingen nøkkel/priser i koden – kun
det committede snapshotet, og ingen nettverkskall ved lesing.

### 4. «≈ X kr per porsjon» på oppskriftssidene

`recipe-data.ts` mater prisbevisene inn i `estimateRecipePricePerServing` for hver publiserte
oppskrift og setter `pricePerServingNok` + `priceSource` (Kassalapp, `restricted`). RecipeDetail viser
estimatet som et faktatall med Kassalapp-attribusjon og ærlig dekning (delsum-varsel når ikke alle
ingredienser har pris). Ingen prisskår, ingen «dyrt/billig», ingen kategorier (ADR 0036-/0078-ånd).

For forklarbarhet (samme ånd som skår-forklaringene) returnerer `estimateRecipePricePerServing` nå en
per-ingrediens-oppdeling (`lineItems`: masse × NOK/kg → kr/porsjon), som RecipeDetail viser som «Slik er
anslaget regnet ut» med produkt/butikk-proveniens. Tallene kan da etterprøves – f.eks. at en enkel
linse-/rotgrønnsaksrett faktisk er billig fordi råvarene er billige, ikke pga. en feil.

## Konsekvenser

- De publiserte oppskriftene viser nå et kr/porsjon-estimat fra faktiske norske butikkpriser
  (4–16 kr/porsjon for de tre publiserte rettene), oppdaterbart ved å kjøre batch-runneren på nytt.
- Snapshotet er butikk-/tidspunktspesifikt; oppdateres ved ny henting. `confidence` er moderat (0,5).
- Nye tester (navn-parser, snapshot-validering, bevisbygging ende-til-ende). Ingen nettverk i CI.
- `web` avhenger nå av `@etisk-mat/public-data` (snapshot + bygger; ingen kall ved import).
- **Kommersiell bruk krever fortsatt betalt Kassalapp-tilgang + ny `allowedUse`-vurdering.**
- GJENSTÅR: ev. bruk av SSBs prisindeks (ADR 0077) til å holde cachede priser ferske mellom hentinger;
  miso/andre ingredienser uten prisdata når katalogen får det.
