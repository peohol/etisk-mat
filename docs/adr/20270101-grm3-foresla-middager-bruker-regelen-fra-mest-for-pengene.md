# ADR 20270101-grm3: Foreslå middager bruker regelen fra Mest for pengene

- Status: Vedtatt av Peder 01.01.2027 («Mye variasjon» på kortet i Dev, som også godkjente resten av tallene). Knappen styres av bryteren `menu_proposals`.
- Dato: 2027-01-01
- Bygger på: [menymotoren](20270101-4dep-menymotoren-er-gjentatt-lokalt-sok-i-en-egen-pakke.md),
  [«Mest for pengene»](../scoring/value-for-money-1.0.0.md) og svaret fra Kunnskap i [#1043](https://github.com/peohol/etisk-mat/issues/1043)

## Kontekst

Leveranse 7 i [den tekniske planen](../plans/maltidsplanlegging-teknisk.md) er «Foreslå middager» i kalenderen. Motoren trenger å vite hvor
god hver rett er alene, og hvor mye variasjon skal bety.

## Beslutning

Vedtatt av Peder:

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
- **En middag er et helt måltid** etter [de vedtatte reglene](../plans/hele-maltider.md). Se tillegget nederst.

## Konsekvenser

- Med bryteren av er kalenderen som før, og de nye handlingene avvises på serveren.
- Den slås på med en rad i `feature_switches`, etter at koden som regner med hele måltider er rullet ut.
- Ingen rett er sikkert ferdig på 30 minutter i dag, så det ønsket kan ikke oppfylles ennå.
- Beskjeden om lite protein gjenstår.

## Tillegg 01.01.2027: fiskemiddager og prisgrense

- **Ønske om fiskemiddager** teller retter som er *bygget rundt* fisk eller skalldyr, etter den kontrollerte hovedråvaren. Litt
  ansjos i en saus teller ikke. Er hovedråvaren ikke vurdert, blir ikke retten regnet med. Kravet heter `main_ingredient` og
  gjelder likt for brukerens KI-agent.
- **Prisgrensen** gjelder snittet per person for middagene som foreslås, og prøves mot det høyeste i prisanslaget. Den gjelder
  maten som går med, ikke hele pakker, og det står i skjemaet.
- **Prisen er fullstendig når alt med oppgitt mengde har pris,** som i «Mest for pengene». Før stengte salt etter smak uten pris
  ute 13 av 20 middager. Regelen gjelder nå også svarene til brukerens KI-agent.
- **Skjemaet viser bare dager og «Hva er viktigst?» fra start.** Resten ligger under «Flere valg», som i den tekniske planen.

## Tillegg 01.01.2027: hele måltider

- **Hver middag regnes med tilbehøret sitt,** med de samme tallene som i «Mest for pengene»: skår, pris, energi og allergener gjelder
  hele måltidet. Forslaget viser tilbehøret, og kalenderen velger det samme når middagen legges inn.
- **Det brukeren unngår, gjelder også tilbehøret.** Passer ikke standarden, brukes et godkjent alternativ: linsesuppen får ris i stedet for
  brød hos den som ikke tåler gluten.
- **En rett som mangler noe den må serveres med, foreslås ikke,** heller ikke når ingen av alternativene passer for brukeren. Mangler bare
  det som anbefales, foreslås den. Er det ikke vurdert om retten er en hel middag, foreslås den heller ikke (`isWholeMeal`).
