# Faglig vurdering av porsjonsmodellene

31. desember 2026 · Etisk mat Kunnskap · Status: **foreløpig**. Tallene er fra simuleringen i `b943965c` med vurderingene i
`7b581b08`, før typevektene var lagt inn og før uavhengig kontroll. De kontrolleres på nytt mot de endelige verdiene.

## Konklusjon

**Modell E anbefales,** med feilrettingene fra B som første steg. Den fjerner porsjonene som er urimelige, og lar resten være.

| Modell | Faglig vurdering |
|---|---|
| A. Dagens | Ikke god nok. Hovedretter til middag går fra 157 til 1309 kcal, mest fordi kildene har ulike vaner |
| B. Rettet | Nødvendig, men løser ikke problemet. Spennet er nesten uendret (157–1296) |
| C. Lik energi | Frarådes. 34 av 38 retter får nytt antall, grønnsaksuppen blir ti ganger større, og ±10 % feil i energien endrer antallet på 19 |
| D. Energiintervall | Bedre, men gjør kjøtt og fisk uten tilbehør for store. Lysingen går fra to porsjoner til én og koster 146 kr |
| E. Kombinert | 11 av 38 får nytt antall. Hele middagen med tilbehør ligger på 339–738 kcal, midterste verdi 543. ±10 % feil i energien gir nytt signal på én rett |

Middelverdien på 543 kcal ligger mellom vanlige norske tallerkener og referansen på 600. Det er det vi ønsket.

## Det simuleringen ikke viser

- **At regelen treffer i 37 av 38 retter, er ikke et uavhengig bevis.** De samme reglene lå til grunn for vurderingene. Tallet viser at
  regelen er tydelig nok til å følges, ikke at den er riktig. En ekte prøve er neste parti nye oppskrifter, vurdert før regelen kjøres.
- **38 retter er lite,** og flere grenser er satt med kjennskap til dem. De bør ikke finjusteres mer nå.
- **E gjør ikke alle retter sammenlignbare.** Salsa, pico de gallo og grønnsaksuppe ligger fortsatt øverst i «Mest for pengene» når alt sorteres
  sammen. Det er riktig oppførsel for porsjonene, for en dipp skal være liten. Rettferdig sammenligning krever samme måltid
  og samme rolle. En hovedrett uten tilbehør ser også billigere ut enn et helt måltid, fordi potetene ikke er med i prisen.
- **Skårene endres nesten ikke.** Største utslag i E er under ett poeng. Porsjonene forklarer derfor ikke funnet i
  [#1024](https://github.com/peohol/etisk-mat/issues/1024).

## Regelvalgene i koden

1. **Kjent tilbehør trekkes fra måltidets energi: støttes.** Forutsetningen er at listen er fullstendig. Er bare salaten på 25 kcal ført opp til en fisk
   som også trenger poteter, venter regelen nesten et helt måltid av fisken og varsler feil. Den som vurderer, må føre opp det mettende tilbehøret også.
2. **Øvre grenser foran nedre når ingenting passer: støttes.** Det hindrer både fire kilo suppe og 1300 kcal pasta.
   For ris med svarte bønner beholder regelen fire porsjoner på 157 kcal, mens to er rimelig. Vi vil ikke endre regelen for én rett.
   Retten får uansett et varsel, og den faglige vurderingen retter den.

## Personlig kcal-mål: her er vi uenige i forenklingen

Forslaget om å dele målet på referansen (800 / 600 = 1,33 av alt) er enkelt og fjerner urimelige tall for dipp og tilbehør. Men det overser hva
retten faktisk inneholder. Den som ber om 800 kcal og velger auberginepannen, får ca. 463 kcal. Da er det ikke lenger et kcal-mål.

**Vi foreslår:**

- **Helt måltid:** skaler etter rettens egen energi, som i dag. Med E er skaleringen for et mål på 600 kcal ×0,84–1,73.
- **Trenger tilbehør:** skaler retten og tilbehøret likt, slik at summen treffer målet.
- **Tilbehør og annet alene:** bruk forholdet mellom målet og referansen.
- **Sett et tak på vekten.** Kan ikke retten nå målet uten en urimelig stor tallerken, stopp ved taket og vis den faktiske energien.
  Resten kan komme fra noe ved siden av.

## Valg som er Peders

1. Retningen: modell E med feilretting først.
2. Referansene og intervallene i [faggrunnlaget](faggrunnlag.md), som appens egne sammenligningstall og ikke kostråd.
3. At nye standardporsjoner innenfor reglene settes av agentene uten spørsmål, og at bare endringer i reglene kommer til ham.
