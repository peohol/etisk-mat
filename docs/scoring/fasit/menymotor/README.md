# Fasit: testmenyer for menymotoren

Uavhengige prøver til menymotoren i [produktplanen](../../../plans/maltidsplanlegging-og-bruker-mcp.md), laget av
Kunnskap 27.12.2026 uten appens kode. Verdiene står i [`testmenyer.json`](testmenyer.json). Bakgrunnen står i
[kunnskapsplanen](../../../plans/kunnskapsgrunnlag-menymotor.md). Motoren (`packages/menu-engine`) prøves mot nr. 2–5, 8 og 9.
Nr. 1 og 7 hører til valget av hele middager, og nr. 6, 10 og 11 til senere leveranser.

**Alle retter, mengder, tider og priser er fiktive.** Utvalgene er små nok til at alle mulige menyer kan telles opp.

## Prøvene

| # | Prøver | Riktig svar |
|---|---|---|
| 1 | Hva som er en gyldig middag | 3 av 10 kandidater, de andre avvises med hver sin grunn |
| 2 | Harde krav samtidig | 4 retter kvalifiserer. Av 4 mulige menyer er 2 lovlige. Korianderfrø stopper ikke retten |
| 3 | Delt råvare gjør to retter bedre sammen | Spinatrettene er dyrest hver for seg (60 kr), men billigst sammen (80 kr) |
| 4 | Ingen løsning | Umulig. Bare 30 minutter hjelper av de prøvde endringene |
| 5 | Aktiv tid, totaltid, forberedelse og ukjent tid | Øvre grense avgjør. Ukjent er verken oppfylt eller brutt |
| 6 | Rester av én tilberedning | Råvarer og matlagingstid telles én gang |
| 7 | Kombinasjon av suppe og brød | Næring og pris summeres. Totaltiden er 45 minutter, ikke 50 |
| 8 | Bytte én dag | Bare onsdag endres. Behovet for spinat går fra 250 til 200 g |
| 9 | Variasjon | Rekkefølger som må gjelde for enhver formel |
| 10 | Statistikk med hull | 30 kr per porsjon, med oppgitt dekning |
| 11 | Personlig tid med få målinger | 1 måling flytter anslaget fra 30 til 32 minutter, 5 målinger til 37 |

## Utregninger

**2.** Av a, b, d og e kan man lage fire menyer: abd, abe, ade og bde. De to siste har bare én vegetarisk rett.

**3.** a+b: 100 + 100 = 200 g spinat, altså én pakke. 40 + 20 + 20 = 80 kr. c+d: 50 + 52 = 102 kr. En motor som velger
de billigste rettene én for én, tar c+d og bommer. Holder ikke spinaten til den andre retten, trengs to pakker
(120 kr), og c+d er best.

**4.** Ingen vegansk rett tar høyst 10 minutter. Med 20 minutter kvalifiserer to, med 30 minutter tre. Uten kravet om
vegansk er det bare to raske retter. Legges tre veganske retter med ukjent tid til, er svaret «mangler data», ikke
«umulig».

**6.** Søndag er dag 0. Tirsdag er dag 2 og fritt frem. Onsdag er dag 3 og krever «sjekk maten først». Fredag er dag 5 og
avvises. 180 kr ÷ 6 = 30 kr per porsjon. Tilberedningen tar 40 aktive minutter. Oppvarming, 5 minutter, føres for seg. Å telle 80 eller 360 kr er feil.

**7.** 240 + 0,8 × 250 = 440 kcal. 13 + 0,8 × 9 = 20,2 g protein. 7 + 0,8 × 5 = 11 kr. Brødet gjøres klart mens suppen koker.

**8.** Før: 75 + 50 + 125 = 250 g, minus 50 g hjemme = 200 g, én pakke og ingen rest. Etter: 75 + 125 = 200 g, minus 50 g =
150 g. Fortsatt én pakke, men 50 g til overs som trenger ny plan.

**10.** Fem tilberedninger har pris: 480 kr ÷ 16 porsjoner = 30 kr. Regnes den ukjente som null, blir det 480 ÷ 20 = 24 kr. Snittet
av rettenes snitt er (30 + 40 + 25 + 30 + 40) ÷ 5 = 33 kr. Begge er feil. Aktiv tid: 120 ÷ 4 = 30 minutter, ikke 120 ÷ 6 = 20.

**11.** Forholdet er faktisk tid delt på oppskriftens anslag. Vekten 5 er et forslag, ikke et funn, og skal prøves mot data. Dev foreslår å bruke midtverdien av forholdene og først etter fem målinger. Her er alle forhold like, så begge gir samme svar.
Én måling på 1,5: exp(ln 1,5 ÷ 6) = 1,070. Fem: exp(5 × ln 1,5 ÷ 10) = 1,225.

## Det som er dekket andre steder

- Ernæring over tid, manglende næringstall og dobbelttelling av etikk: [ernæring over tid](../ernaering-over-tid/README.md).
- Holdbarhet etter åpning, frysing og tining: [holdbarhet](../../../product/holdbarhet-og-oppbevaring.md).
- Pakninger, lake og spiselig andel: [pakninger](../../../product/pakninger-spiselig-andel-og-svinn.md).
