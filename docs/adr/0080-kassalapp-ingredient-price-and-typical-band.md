# ADR 0080: Pris per ingrediens med «typisk spenn», og jevnlig re-henting

- Status: Akseptert
- Dato: 2026-06-15
- Relatert: ADR 0078/0079 (Kassalapp kr/porsjon), ADR 0036 (skårer ikke nytelse), ADR 0053 (Routines),
  ADR 0077 (SSB-pris).

## Kontekst

Etter at kr/porsjon-estimatet kom på plass (ADR 0079) var to ting ønsket fra repo-eier:

1. **Pris vises per INGREDIENS** (kr/kg) med «Sist sjekket [dato]» og Kassalapp som kilde, og
   oppskriftsprisen er bare den massevektede summen normalisert per porsjon. (Dette var allerede
   arkitekturen – prisene lagres per ingrediens, ikke per oppskrift.)
2. **Et «typisk spenn»** i tillegg til ett tall, fordi kr/kg varierer mellom merker/varer.
3. **SSB trengs ikke** for kr/porsjon (SSB gir prisINDEKS, ikke kroner); Kassalapp re-hentes heller
   med jevne mellomrom.

## Beslutning

### 1. Hovedtall + trimmet «typisk spenn» per ingrediens (økologisk/premium utenfor)

Hvert ingrediens-prisbevis beholder ett **hovedtall** (kr/kg fra det kuraterte, representative
hverdagsproduktet) og får i tillegg et **bånd** `nokPerKgLow..nokPerKgHigh` (+ `bandSampleSize`):

- Båndet bygges fra sammenlignbare HVERDAGSvarer i samme søk (bredere navnefilter = `match` uten
  størrelses-token, så form-ord som «siktet»/«knuste» beholdes).
- **Økologisk/premium og tydelig bearbeidede/sammensatte former + barnemat** filtreres bort
  (`GLOBAL_BAND_EXCLUDE` + ev. per-ingrediens `exclude`). Repo-eier-valg: økologisk holdes utenfor (kan
  bli et eget valg senere).
- `computePriceBand` (ren, testet) trimmer rundt **hovedtallet som anker** (behold `[anker/2,5,
  anker·2,5]`), så premium/spesial ikke blåser opp spennet. «Typisk» = «varer i samme prisklasse som
  hverdagsvaren». For tynt grunnlag (< 2 varer etter trimming) → kun hovedtall, uten spenn.

Domenet er uendret: `EvidenceItem.value` er fortsatt hovedtallet, så `estimateRecipePricePerServing`
er upåvirket. Båndet bæres i snapshot-raden og vises på ingrediens­siden («Pris»: hovedtall, «Typisk
X–Y kr/kg», «Sist sjekket dd.mm.åååå · Kilde: Kassalapp»).

### 2. SSB beholdes ikke for kr/porsjon; Kassalapp re-hentes jevnlig

SSB-prissnapshotet er i dag ikke koblet til noen funksjon. Kr/porsjon dekkes fullt av Kassalapp, og
**re-henting med jevne mellomrom (kvartalsvis er nok for råvarepris)** holder tallene ferske:
`pnpm --filter @etisk-mat/public-data acquire-kassalapp-pricelist` committer et nytt snapshot.
Hentingen skalerer med antall DISTINKTE ingredienser (ikke oppskrifter × ingredienser), så den
forblir liten. Selve PLANLEGGINGEN (Routine/cron) er en repo-eier-/miljøhandling (ADR 0053). SSB
beholdes sovende og kan gjenbrukes senere til en egen «prisutvikling»-visning.

## Konsekvenser

- Ingrediens­sidene viser nå kr/kg + «typisk spenn» + «Sist sjekket», med Kassalapp-attribusjon.
- Mer ærlig om variasjon uten å miste ett sammenlignbart hovedtall; økologisk/premium forvrenger ikke.
- Nye tester (`computePriceBand`, ingrediens-pris-visning). Ingen nettverk i CI.
- GJENSTÅR (repo-eier/senere): planlagt kvartalsvis re-henting; ev. økologisk som eget valg; ev.
  spenn på oppskriftsnivå; pris for ingredienser uten prisdata i Kassalapp (f.eks. miso).
