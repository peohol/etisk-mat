# Faglig vurdering av porsjonsmodellene

31. desember 2026 · Etisk mat Kunnskap · Bygger på [simuleringen](simulering.md) i `1161d9cc`, med vurderingene som er uavhengig kontrollert

## Konklusjon

**Modell E anbefales,** med feilrettingene fra B som første steg. Den fjerner porsjonene som er urimelige, og lar resten være.

| Modell | Faglig vurdering |
|---|---|
| A. Dagens | Ikke god nok. Hovedretter til middag går fra 157 til 1309 kcal, mest fordi kildene har ulike vaner |
| B. Rettet | Nødvendig, men løser ikke problemet. Spennet er nesten uendret (157–1296) |
| C. Lik energi | Frarådes. 34 av 38 retter får nytt antall, grønnsaksuppen blir sju ganger større, og ±10 % feil i energien endrer antallet på 19 |
| D. Energiintervall | Bedre, men gjør kjøtt og fisk uten tilbehør for store. Lysingen går fra to porsjoner til én og koster 146 kr |
| **E. Kombinert** | **10 av 38 får nytt antall.** Hovedrettene til middag går fra 238 til 713 kcal, og fra 314 til 738 med tilbehøret. ±10 % feil i energien endrer regelens forslag på 6 |

Middagene med tilbehør har en midterste verdi på 533 kcal i E. Det er litt under referansen på 600. Det er greit, for 600 er et
sammenligningstall og ikke et mål hver rett skal treffe.

**Fire retter ligger utenfor kontrollen også med E,** mot 11 i dag. Alle har en begrunnelse. Ris med svarte bønner har
314 kcal, rundt en femtedel under grensen på 400. Frittata har litt lite energi også med frukt til. Ris med tofu og arme riddere veier lite: den første er energitett, og hos den andre er pålegget ikke med.

## Det simuleringen ikke viser

- **At regelen gir samme antall som vi valgte i 34 av 38 retter, er ikke et uavhengig bevis.** De samme reglene lå til grunn for
  vurderingene. Tallet viser at regelen er tydelig nok til å følges, ikke at den er riktig. De fire andre er frittata, gresk salat, guacamole
  og tzatziki. I de tre siste var kildetallet vårt eget anslag, og da velges et antall som ligger godt innenfor.
- **38 retter er lite,** og grensene er satt med kjennskap til dem. Regelen for vannrik mat (85 % av nedre energigrense) kom til etter den
  første simuleringen, og tar bort varselet på to av de samme rettene, auberginepannen og kikertgryten. Den er faglig rimelig, men ikke
  prøvd på nye retter. Grensene bør ikke finjusteres mer nå. En ekte prøve er de neste ti oppskriftene, vurdert før regelen kjøres.
- **Vekten er det svakeste leddet.** ±20 % feil i ferdig vekt endrer regelens forslag på 13 av 38 retter. Derfor skal regelen foreslå og en
  agent avgjøre.
- **E gjør ikke alle retter sammenlignbare.** Salsa, pico de gallo og grønnsaksuppe ligger fortsatt øverst i «Mest for pengene» når alt sorteres
  sammen. Det er riktig oppførsel for porsjonene, for en dipp skal være liten. Rettferdig sammenligning krever samme måltid
  og samme rolle. En hovedrett uten tilbehør ser også billigere ut enn et helt måltid, fordi potetene ikke er med i prisen.
- **Skårene endres nesten ikke.** Største utslag i E er 0,8 poeng for helse og 0,3 for etikk, begge på tzatziki. Porsjonene forklarer derfor
  ikke funnet i [#1024](https://github.com/peohol/etisk-mat/issues/1024).

## Regelvalgene i koden

1. **Kjent tilbehør trekkes fra måltidets energi: støttes.** Forutsetningen er at listen er fullstendig. Er bare salaten på 25 kcal ført opp til en fisk
   som også trenger poteter, venter regelen nesten et helt måltid av fisken og varsler feil. Den som vurderer, må føre opp det mettende tilbehøret også.
2. **Øvre grenser foran nedre når ingenting passer: støttes.** Det hindrer både fire kilo suppe og 1300 kcal pasta.
   For ris med svarte bønner foreslår regelen to porsjoner, som vi også valgte. Retten har fortsatt lite energi (314 kcal mot nedre grense på 400) og får et begrunnet unntak.
3. **Vannrik mat godtas ned til 85 %: støttes,** med forbeholdet om overtilpasning over.

## Personlig kcal-mål

Kunnskap og Dev er enige om dette:

- **Helt måltid:** skaler etter rettens egen energi, som i dag. Med E er skaleringen for et mål på 600 kcal mellom ×0,84 og ×1,91.
- **Trenger tilbehør:** skaler retten og det kjente tilbehøret likt, slik at summen treffer målet.
- **Tilbehør og annet alene, eller ukjent tilbehør:** bruk forholdet mellom målet og referansen for måltidet.
- **Sett et tak på vekten.** Kan ikke retten nå målet uten en urimelig stor tallerken, stopp ved taket og vis den faktiske energien.
  Resten kan komme fra noe ved siden av. Kunnskap fastsetter taket når dette bygges.

Å dele målet på referansen for alle retter ville vært enklere, men da er det ikke lenger et kcal-mål. Den som ber om 800 kcal og velger
auberginepannen, ville fått ca. 463.

## Valg som er Peders

1. Retningen: modell E med feilretting først.
2. Referansene, intervallene og reglene i [faggrunnlaget](faggrunnlag.md), som appens egne sammenligningstall og ikke kostråd.
3. At nye standardporsjoner innenfor reglene settes av agentene uten spørsmål, og at bare endringer i reglene kommer til ham.
4. At kcal-målet gjelder hele måltidet og ikke hver rett.
