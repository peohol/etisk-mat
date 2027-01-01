# ADR 20270101-grm3: Foreslå middager bruker regelen fra Mest for pengene

- Status: Foreslått. Tallene avgjøres av Peder, og knappen er slått av til da (bryteren `menu_proposals`).
- Dato: 2027-01-01
- Bygger på: [menymotoren](20270101-4dep-menymotoren-er-gjentatt-lokalt-sok-i-en-egen-pakke.md),
  [«Mest for pengene»](../scoring/value-for-money-1.0.0.md) og svaret fra Kunnskap i [#1043](https://github.com/peohol/etisk-mat/issues/1043)

## Kontekst

Leveranse 7 i [den tekniske planen](../plans/maltidsplanlegging-teknisk.md) er «Foreslå middager» i kalenderen. Motoren trenger å vite hvor
god hver rett er alene, og hvor mye variasjon skal bety.

## Beslutning

Forslag til Peder:

- **Hvor god en rett er, regnes som i «Mest for pengene»:** etikk 80 %, pris 20 %. Da sier appen det samme to steder. Tallet
  rundes til nærmeste 5, så små forskjeller ikke avgjør. Foreløpige skårer regnes som ukjente.
- **Setter brukeren ett hensyn først,** teller helse, miljø eller dyrevelferd halvparten, og de to andre deler resten. Prisen teller som ellers.
  Med «Lav pris» teller prisen 60 %.
- **Variasjon:** lik hovedråvare trekker mest (0,8), så lik rettstype (0,4) og likt kjøkken (0,3). Ulike kikerter regnes som samme råvare.

Valgt i utviklingen:

- **Ønskene er krav.** Går de ikke opp, sier appen det og viser lettelser den har prøvd. Den endrer aldri et ønske selv.
- **«Høyst 30 minutter» prøves mot den lengste tiden i anslaget.** Retter som bare kanskje holder, foreslås ikke, men nevnes når det ikke går.
- **En rett som har eller kan ha noe brukeren unngår, foreslås ikke og nevnes ikke.** Kan ikke matprofilen leses, kommer det ikke noe forslag.
- **Et fast kosthold følger med.** Har brukeren lagret «Vegetar» eller «Vegansk» som filter, er det valgt fra start, synlig blant ønskene.
  Appen foreslår aldri å gi slipp på det.
- **Ingenting lagres før brukeren legger forslaget inn.** Da prøves dagene på nytt, og alt legges inn eller ingenting. Det kan
  angres samlet. Har en annen enhet lagt inn noe i samme øyeblikk, oppdages det rett etterpå, og forslaget tas ut igjen.
- **Det som alt står i kalenderen, endres ikke.** De siste fire ukene teller med, så man ikke får det samme igjen med en gang.
- **Middag er hovedretter som er merket som middag,** til [reglene for hele måltider](../plans/hele-maltider.md) er avgjort.

## Konsekvenser

- Med bryteren av er kalenderen som før, og de nye handlingene avvises på serveren.
- Å slå den på krever Peders ja til tallene over og en rad i `feature_switches`, som legges inn i en egen PR.
- Ingen rett er sikkert ferdig på 30 minutter i dag, så det ønsket kan ikke oppfylles ennå.
- Beløpsgrense tilbys ikke. Salt og pepper uten pris gjør at 13 av 20 middager ikke har full pris, og da kan ingen love at et beløp holder.
- Ønske om fisk og beskjeden om lite protein venter på henholdsvis et krav for hovedråvare og reglene for hele måltider.
