# ADR 20270101-wq7m: Kcal-målet gjelder hele måltidet

- Status: Akseptert. Peder valgte «Ja, bygg hele modellen» 31.12.2026, der dette er steg 4. Kunnskap har fastsatt grensene.
- Dato: 2027-01-01
- Bygger på: [ADR 20270101-h4x4](20270101-h4x4-standardporsjoner-ved-siden-av-kildens-antall.md),
  [ADR 0125](0125-kcal-scaling-sufficient-coverage.md) (når energien er kjent nok til å skalere)

## Kontekst

Kcal-målet gjaldt hver rett for seg. Med mål 600 ble salsa 43 ganger så stor, og frikadellene 600 kcal kjøttkaker før
potetene. Målet virket på oppskriftssiden og i oversikten, men ikke i handlelista, kalenderen eller for brukerens KI-agent.

## Beslutning

1. **Målet gjelder måltidet.** `personalPortion` i `packages/domain` sier hva målet skal deles på:

   | Retten er | Målet deles på |
   | --- | --- |
   | Et helt måltid, eller ikke vurdert | Energien i retten |
   | Hoveddel med kjent tilbehør | Retten og tilbehøret, så begge følger målet likt |
   | Hoveddel med ukjent tilbehør | Referansen for rettens eget måltid (middag 600, lunsj 500, frokost 400) |
   | Tilbehør, forrett, dessert og snacks | Alltid en vanlig middag, 600 kcal, og aldri mindre enn halv porsjon |

   Ble snacks delt på referansen for et mellommåltid, ville mål 600 gitt tre stykker bananbrød.

2. **Porsjonen stopper når den blir for mye mat:** ved 1,5 ganger den høyeste vanlige vekten for retten, eller for gruppen den
   hører til (900 g for et helt måltid, 675 g for en hoveddel). Uten kjent vekt stopper den ved det dobbelte. Oppskriftens egen
   porsjon gjøres aldri mindre av dette. Appen viser da energien porsjonen faktisk gir, og hvorfor.
3. **Alle steder regner med `recipeScale`:** oppskriftssiden, matlagingen, oversikten, begge handlelistene, retter åpnet fra
   kalenderen og brukerens KI-agent. «Bruk som standard» gjelder alle stedene der brukeren ikke har valgt noe annet.

Grunnlaget er de vanlige vektene per rettstype fra Matvaretabellen. Tyngste ferdigmiddag der er 590 g. Dette er skjønn fra
Kunnskap: 1,5, 2 og 0,5, gruppegrensene, ± 50 % rundt de vanlige vektene, 600 kcal som felles deler, og at tilbehøret følger
målet i samme forhold. Taket er en stoppregel, ikke et råd om å spise 900 g.

## Konsekvenser

- Uten mål er alt som før. Med mål 600 treffer alle hele måltider målet, og ingen av de 38 rettene når taket. Med mål 800
  når seks retter det. Måltidet gir da minst ca. 660 kcal.
- Prisen per porsjon følger samme regel, så tilbehør blir ikke lenger kunstig dyrt når brukeren har satt et mål. Parameterne i
  «Mest for pengene» er de samme.
- Handlelista endres for dem som har valgt «Bruk som standard». Det som alt er kjøpt, trekkes fra som ved andre endringer.
- Tillegg 01.01.2027, da måltider fikk valgbart tilbehør ([ADR 20270101-ws1v](20270101-ws1v-hele-maltider-tilbehor-teller-nar-maltider-sammenlignes-og-a.md)):
  for en planlagt rett deles målet på energien i retten med tilbehøret som er valgt, likt i menyforslaget, handlelista og matlagingen.
  Har brukeren tatt bort tilbehøret, gjelder rettens eget grunnlag. Oppskriftssiden er uendret.
- Kalenderen lagrer fortsatt bare antall porsjoner. Endrer brukeren målet, gjelder det også planlagte retter som ikke er laget.
