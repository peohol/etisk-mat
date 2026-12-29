# ADR 20261214-0rc7: Dekning for klima og pris per porsjon

- Status: Akseptert
- Dato: 2026-12-14
- Bygger på: ADR 0074/0091 (ærlige miljøhull), ADR 0107 (AGRIBALYSE-fallback), ADR 0139
  (prisdenyliste for vann), ADR 0178 (ikke aktuelt), ADR 0190 pkt. 8 (hele krydder uten vekt),
  Fase 8 (dekningsterskel 0,9 for energi), uavhengig fasit (#603/#602)

## Kontekst

Kunnskaps uavhengige fasit for tzatziki, gresk salat og speilegg fant tre avvik i oppskriftsvisningen:

1. **#621:** Tzatziki viste 3,8 kr per porsjon selv om bare 9,7 % av massen hadde pris. Merknaden
   «minstemål» var riktig, men tallet så ut som prisen for hele retten (falsk presisjon).
2. **#620:** Klimatallet for gresk salat ble merket som minstemål selv om de eneste linjene uten
   klimatall var salt og pepper, der klima er avgjort «ikke aktuelt» (regel a76136bb).
3. **#622:** Balsamico og vineddik brukte AGRIBALYSE-raden for eplecidereddik, selv om AGRIBALYSE har
   egne rader for begge.

ADR 0178 pkt. 5 sa at «ikke aktuelt» ikke endrer dekning, og at en endring er en faglig beslutning
for Kunnskap. Kunnskap ba om endringen i #620.

## Beslutning

1. **Felles dekningsgate** (`packages/scoring/src/massCoverage.ts`): energigrunnlaget og kr per porsjon
   bruker samme regel. Minst 90 % av rettens masse må være løst (etter vekt der det går), og minst
   90 % av den løste massen må ha data. «Etter smak»-linjer og telte hele krydder som tas ut før
   servering (laurbærblad, regel 4ea97974) holdes utenfor.
2. **Pris under terskelen er «mangler».** `estimateRecipePricePerServing` gir da ingen kr per porsjon,
   og visningen sier hvilke ingredienser som mangler pris. Over terskelen vises delsummen som før med
   minstemål-merknad, nå med navnene på det som mangler. Vann (prisdenylisten, ADR 0139) koster 0 og
   teller som dekket.
3. **Klima «ikke aktuelt» teller som dekket.** `isEnvironmentNotApplicable` i `packages/impact` er
   regel a76136bb i kode: salt, vann og tørket krydder. Det er en delmengde av de dokumenterte
   miljøhullene; ferske urter og smør/margarin er fortsatt hull (mangler). Matchen er streng: navnets
   hovedledd (før første komma) eller dets siste ord må være et av ordene, uten bøyning, så «Saltet
   smør» og «Laks, saltet» aldri gir et klimatall som ser komplett ut, men er for lavt. Slike linjer bidrar 0 og
   gjør ikke klimasummen til et minstemål, heller ikke når de mangler masse. De tolv godkjente
   miljømerkingene i `ingredient_gap_not_applicable` (14.12.2026) faller alle inn under regelen.
4. **Minstemål-merknaden gjelder klimatallet.** Andre miljøindikatorer som er en delsum (for eksempel
   arealbruk, som AGRIBALYSE ikke har), merkes per rad med † i stedet for at hele miljøkortet blir
   «minstemål».
5. **Egne AGRIBALYSE-rader for eddik:** balsamicoeddik bruker «Vinaigre balsamique» (11091) og vineddik
   «Vinaigre» (11018), hentet med ekstraksjonsskriptet. Eplesidereddik beholder «Vinaigre de cidre».

### Tillegg 26.12.2026 (#750)

6. **«Miljø er dekket» betyr at ingrediensen har klimatall** (`hasClimateValue`), i hull-oversikten,
   agentkøen, pipelinen og oppskriftsvisningen. Et avskogingsflagg eller en annen miljøindikator alene er ikke
   nok. Smør hadde bare flagget, så hullet var skjult.
   *Endret 26.12.2026* ([#801](https://github.com/peohol/etisk-mat/issues/801)): i hull-oversikten, agentkøen
   og pipelinen kreves også økotoksisitet (`hasEnvironmentCoverage`, ADR 20261226-r8cf pkt. 7–9). Kortet på
   oppskriftssiden gjelder fortsatt bare klimatallet.
7. **Smør og margarin er vanlige hull.** Poore & Nemecek har ingen kategori for dem, men AGRIBALYSE har egne
   rader. De er derfor ikke lenger i `isEnvironmentDocumentedHole`, og agentene kan fylle dem med kontroll. Dette
   erstatter det punkt 3 sier om smør og margarin.
8. **Miljøkortet navngir det klimatallet er uten**, som priskortet gjør.
9. **Kaloriadvarselen i vurderingen (`missing_kcal_scaling`)** bruker samme grunnlag og dekningsregel som
   skåringen og oppskriftssiden (`energyBaseForScaling`), med datalån og uten «etter smak»-linjer.

### Tillegg 28.12.2026 (#884)

10. **De godkjente «ikke aktuelt»-merkingene i databasen teller som dekket med bidrag 0** i summene for energi,
    næring, klima og pris, på nettstedet og i pipelinens kaloriadvarsel. Kunnskap ba om det etter å ha regnet
    kyllinggryten for hånd: sukkerkuløren (næring «ikke aktuelt») blåste opp energien i de andre linjene, og
    oregano (klima «ikke aktuelt») gjorde klimasummen til et minstemål. Navneregelen i punkt 3 gjelder fortsatt,
    så salt, vann og tørket krydder er dekket også uten databasen. Kan ikke merkingene leses, vises summene som
    delsummer. Skårene endres ikke. En merking som venter på kontroll, teller ikke.
    En `negligible`-merking gjelder alle oppskrifter uansett mengde, så kontrolløren må se på alle bruk av varen.
    **Unntak (#890):** for næring i kategorien `sauser_smakstilsetninger` gjelder merkingen bare til og med 1 ss
    (15 ml eller 15 g) av varen per oppskrift, for regel efd46982 gjelder «teskjemengder». Er mengden større,
    eller kan den ikke måles, er næringen ufullstendig. Linjer uten mengde er uendret. Klima og pris har ingen
    mengdegrense. Samme grense gjelder når det avgjøres om oppskriften er publiseringsklar, i pipelinen og i
    agentkøen (#938, `closedGapsForRecipe`): over 1 ss står næringshullet åpent i den oppskriften.
11. **Fasittesten regner med det samme ingrediensgrunnlaget som live-appen** (datalån, Matvaretabellen-rader,
    «ikke aktuelt» og slettede utlånere), eksportert til `docs/scoring/fasit/grunnlag/ingredienser.json`.

## Konsekvenser

- Oppskrifter der en stor del av massen mangler pris, viser «Mangler pris for …» til prisene er
  fylt. Det gjelder flere oppskrifter i fil-korpuset; live-sidene bruker i tillegg prisene i
  databasen.
- kcal-skalering for retter med laurbærblad blir ikke lenger blokkert av bladet.
- Fasitfilene har ikke lenger `knownDeviation` for #620, #621 og #622.
- Regel a76136bb står både i databasen (merkingene) og i koden. En ny godkjent merking virker uten kodeendring
  (punkt 10).
