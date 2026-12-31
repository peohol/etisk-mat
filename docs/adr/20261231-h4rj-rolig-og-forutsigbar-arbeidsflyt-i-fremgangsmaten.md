# ADR 20261231-h4rj: Rolig og forutsigbar arbeidsflyt i fremgangsmåten

- Status: Akseptert (repo-eiers bestilling 31.12.2026)
- Dato: 2026-12-31
- Endrer: [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md) (målet, pkt. 2,
  4, 11 og 12). Resten der gjelder fortsatt. Metoden for skåring er uendret.

## Kontekst

Den forrige revisjonen fjernet «løkbollen» og unødvendige boller, men gikk for langt. Auberginepannen ble seks lange steg:
alt kuttes i ett steg uten å si hva som holdes fra hverandre, kikertene avrennes midt i kokingen, og «Kok risen imens»
står sist i et annet steg. Kunnskap fant lignende problemer i 14 av 38 oppskrifter; 24 er gode slik de er.

Årsakene lå i reglene våre:

- Målet var «minst mulig unødvendig arbeid, oppvask, utstyr og lesing». Oppmerksomhet, tidspress og hukommelse sto ikke der.
- Rådene trakk én vei: klargjør hver ting der den trengs, gå rett fra fjølen, slå sammen, «sett risen til koking mens
  sausen putrer». Eksemplene var bare retter der det stemmer.
- Kontrollen fikk beskjed om at hakking underveis ikke er feil, og funnene den likevel gjorde, hadde ingen virkning.
- Utstyrsoversikten viste «bolle» når retten trengte tre.

## Beslutning

**Målet er å minimere den samlede praktiske og mentale belastningen for den som lager maten.** Oppmerksomhet er en knapp
ressurs. Færrest steg, ord eller boller er underordnet.

1. **Arbeidsflyten planlegges før stegene skrives.** Det en tidskritisk del trenger, er klart før den begynner. Lange,
   rolige ventetider brukes fortsatt, og en rett som ikke trenger klargjøring på forhånd, får det ikke.
2. **En beholder brukes når den gjør arbeidet lettere.** Det som skal i samtidig, ligger sammen; det som skal i til
   ulik tid, holdes atskilt, og teksten sier det. Helst brukes det som alt er i bruk (dørslaget, målebegeret, den kalde
   gryten), når det ikke trengs til noe annet imens.
3. **Ett steg har ett arbeidsmål.** Kokken skal kunne lese det én gang og legge telefonen fra seg. Det er ingen
   grense for ord eller setninger.
4. **Tilbehør er egne prosesser** med klargjøring og eget oppstartssteg. Tider og vannmengder kilden ikke har, finnes aldri
   opp: kokken gjør det klart etter pakken. Teksten kan oppgi summen av kildens egne tider når setningen sier at den er det
   («18–22 minutter til sammen»). En nedtelling bruker aldri en slik sum.
5. **Kontrollen er en praktisk gjennomgang.** Den uavhengige kontrollen går gjennom stegene som en som står alene på et vanlig
   kjøkken og bare har lest så langt. Skribenten og kontrollen har samme mål, samme gjennomgang og samme to spørsmål
   (`practicalCooking.ts`).
6. **Funn om arbeidsflyten får stegene skrevet på nytt, én gang.** De har egen kategori (`arbeidsflyt`). Kandidaten går
   `equipped → explained`, og skribenten får funnene og det forrige forsøket. Består funnene, følger de med som vanlige merknader, så to
   uenige agenter aldri går i løkke. Et ferdig utkast endres aldri av kjøringen; funnene skrives ut så de når den som skrev det.
7. **Koden merker, den dømmer ikke.** `workflowSignals` finner klargjøring til ulik tid uten at teksten sier hvor maten legges,
   klargjøring mens noe steker, prosesser som starter midt i et annet steg, og ting lista vil ha revet eller hakket
   uten at noe steg gjør det. Merkene vises for kontrollen og i `pnpm pipeline outdated-steps`. De stopper aldri noe.
8. **Utstyrsoversikten teller.** Tar teksten i bruk tre boller, står det «3 boller». Teksten nummererer eller navngir dem ikke.

Vurdert og valgt bort: harde krav (minst så mange klargjøringssteg, høyst så mange setninger, avvisning på merkene). De ville gitt
frikadellene steg de ikke trenger, og gjentatt feilen fra de to forrige rundene med motsatt fortegn. En egen ekstra
kontrollagent ble også valgt bort, for kontrollen vi har, kan gjøre gjennomgangen i den samme kjøringen.

## Konsekvenser

- En oppskrift med funn koster to agentsvar ekstra, høyst én gang.
- Auberginepannen og frikadellene er testet som referanser med de samme reglene, sammen med wok, langtidskokt gryte og baking.
  Auberginepannen står ikke i instruksene. Kjøttkakene der, som er fra forrige versjon, ligner frikadellene, så de prøver
  bare at enkle retter fortsatt er enkle.
- Datamodellen er uendret: hva som går samtidig, står i teksten og i nedtellingene. Tilpasning til brukerens egen koketid er
  beskrevet som en mulig videreutvikling i [produktnotatet](../product/guided-cooking-mode.md), men ikke bygget.
