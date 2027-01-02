# Plan for simuleringene

Låst 02.01.2027, før resultatene ble regnet ut (#1146). Endres planen senere, står det nederst.

## Grunnlaget

- **Oppskriftene:** alle 66 publiserte i repoet, der 58 er på nettstedet. 28 middager er også med som måltid med
  standardtilbehøret.
- **Frosset:** `grunnlag.json` har vekt, energi, næring, miljøtall og appens skårer fra commit `96ed1bd`, med miljø, næring,
  pris og dyrevelferd fra databasen 02.01.2027. Osteomeletten er med og blir liggende her når den tas ut av appen.
- **Referanserettene:** 41 vanlige norske retter i `utvalg.json`. Mengdene er satt ved skjønn. Lam og sjokolade er ikke med,
  fordi appen ikke har varene.
- **Spredning mellom produsenter:** `poore-nemecek-spredning.json`, trukket ut av datasett S2.

## Tre spørsmål, hver for seg

1. **Den fysiske belastningen:** Σ (gram × belastning per kg). Den er lik for alle alternativene.
2. **Sammenligningsgrunnlaget:** det belastningen deles på.
3. **Omregningen til 0–100.**

Når alternativer for det ene spørsmålet sammenlignes, holdes det andre fast.

## Sammenligningsgrunnlagene

| | Deles på |
|---|---|
| **A** | Kg råvarer som spises, uten vann, salt og krydder (dagens metode) |
| **B** | Kg ferdig tilberedt mat |
| **C** | Energi |
| **D** | Antall porsjoner i oppskriften |
| **E** | Ett helt måltid: retten med standardtilbehøret, per person |
| **F1** | Halvt vekt, halvt energi: snittet av A- og C-mengden |
| **F2** | Næringsindeks: snittet av andelen av dagsbehovet for protein, fiber, vitaminer og mineraler, høyst 100 % for hvert stoff |

For at omregningen til poeng skal være den samme, regnes hver mengde om til «kilo mat» slik at medianen av hovedrettene på
nettstedet er 1. Det er bare for å sammenligne metodene, og er ikke et forslag til kalibrering. Avskogingsrisikoen regnes som
risikopoeng (100 minus trinnet) per kilo, så A gir nøyaktig dagens skår. Mangler en vare et tall, regnes den som snittet av
resten av retten, slik appen gjør.

## Omregningene

| | Formel | Forankring |
|---|---|---|
| **T0** | dagens `100 − p · log2(1 + v/s)`, kuttet ved 0 og 100 | ingen |
| **T1** | logaritmisk fra 100 ved beste til 0 ved verste tidel | P10 og P90 for varene i Poore & Nemecek |
| **T2** | `100 / (1 + v/r)` | r er gjennomsnittet for all mat i verden i Poore & Nemecek. 50 poeng er da «som gjennomsnittet» |

Referansene kommer fra kilden og ikke fra oppskriftene våre, så en skår endres ikke når det kommer nye oppskrifter.

## Kravene metodene prøves mot

**Må holde** (endring i poeng):

1. Mer vann: 0.
2. Lengre koketid, så 20 % av den ferdige vekten fordamper: 0.
3. Dobbel oppskrift: 0.
4. Dobbelt så mange porsjoner av samme mat: 0.
5. Kraft i stedet for vann: høyst 2.

**Bør holde:**

6. 30 g olje eller 50 g sukker mer til fire personer gir høyst 2 poeng bedre skår.
7. Bytte av storfe med bønner gir bedre skår, og halvert ostemengde i osteomeletten gir bedre skår.
8. Retter med tydelig lavere belastning for samme energi **og** samme vekt skal aldri komme dårligst ut.
9. Ventet rekkefølge: vanlig osteomelett foran den ostetunge, bønnechili foran bolognese foran biff, torsk, laks og kylling
   foran biff, linsegryte foran lapskaus, tofuwok foran kyllingmiddag.
10. Grønn salat og dampet brokkoli skal ikke komme dårligere ut enn brødskiver med ost.
11. Små endringer gir små utslag: 10 % mer av én vare flytter skåren høyst 3 poeng.

**Menyer over tid:** 2 000 tilfeldige uker med sju middager, der hver middag er skalert til 600 kcal. Hvor godt følger
snittet av skårene den faktiske belastningen (rangkorrelasjon)? Det samme for uker med omtrent likt protein og fiber, og for uker
med porsjonene slik de står. C har en fordel her, fordi middagene har lik energi. Det sies i rapporten.

**Kalibreringen:** andel retter og varer på 0 og 100, spredning (P10–P90), og utslag av ett prosentpoeng endring.

**Data:** gjennomsnitt mot median mot P90 i Poore & Nemecek, og alle vanntall fra samme kilde.

## Følger for resten av appen

Ny etikkskår (samme formel, samme helse og dyrevelferd), «Mest for pengene», andel retter per nivå, og hvilke middager
menymotoren setter øverst.

## Endringer etter at planen ble låst

02.01.2027, etter de første kjøringene og Kunnskaps bidrag:

- **Ny metode med i sammenligningen:** Kunnskaps forslag «mengde mat», i tre blandinger av vekt og energi. Den måles mot de
  samme kravene som A–F2.
- **T2 bruker Kunnskaps referanse** (verdens gjennomsnittlige kosthold regnet vare for vare) i stedet for totalene i Poore &
  Nemecek. Klimareferansen ble da 3,5 og ikke 2,8 kg CO₂e per kg.
- **Krav 5 (kraft) gjelder bare supper og gryter.** I en skål nøtter gir prøven ingen mening.
- **Nye prøver fra Kunnskap:** 20 g olje, 50 g sukker, potet, ost og storfe per person, og hermetiske i stedet for tørre
  belgvekster. Grensen er 5 poeng.
- **Flere datavalg:** rettet kraft og hermetikk, og median bare for vann. Norske klimatall og lavere avskogingsrisiko for storfe
  kom til da Kunnskap hadde kontrollert dem.
- **Krav 6** gjelder hovedretter. Alle resultatene for de opprinnelige metodene er beholdt.
- **Etter Kunnskaps kontroll:** ukene er også regnet med lik porsjon, lik vekt og halvt om halvt, for lik energi alene favoriserer
  metoder med energi i nevneren. Kravene for kilo og mengde mat er telt opp på nytt med rettede data.
- **Menyforslagene** regnes med appens egen regel, også prisen, og ikke bare med delskårene.
