# Praktiske mengder

Hvordan mengdene velges når en oppskrift lages til et annet antall porsjoner. Beslutningen står i
[ADR 20261231-jedn](../adr/20261231-jedn-praktiske-mengder-ved-endret-porsjonstall.md), koden i
`packages/domain/src/practicalQuantity/`.

## Hvem eier hva

| Del | Hvor | Eier |
|---|---|---|
| Format, klasser og standard per kategori | `rules.ts` | Dev legger inn, Kunnskap avgjør det faglige |
| Mulige mengder, og hva som er tungvint | `candidates.ts` | Dev |
| Valget og kontrollen av hele retten | `engine.ts` | Dev |
| Tall i notater og steg | `textAmounts.ts` | Dev |
| Egenskaper per ingrediens | `data/quantities/ingredients.json` | Kunnskap |
| Unntak per oppskrift | `data/quantities/recipes.json` | Kunnskap |

Stykkvekt, tetthet og spiselig andel ligger der de alltid har ligget, og kopieres ikke hit.

## Slik velges en mengde

1. Oppskriftens egen mengde ganges med skalaen. Det skjer alltid fra originalen.
2. Motoren lager praktiske mengder rundt den: runde vekter og volum, skjemål, hele, halve og kvarte stykker, og hele pakninger.
3. Mengder utenfor toleransen forkastes. ⅛ ts regnes alltid som innenfor, fordi ingen måleskje er finere (unntatt i bakst, og for det som har `pinchMl` eller `strictSpoon`).
4. Den med lavest kostnad velges. Kostnaden er avviket, hvor tungvint målet er, og resten som kan gå til spille.
   Er to like gode, vinner den med minst avvik.
5. Er ingenting innenfor, byttes først mål (vekt i stedet for brøkdelen av en boks). Hjelper ikke det, brukes det
   nærmeste, aldri null, og linjen telles i rapporten. Er toleransen trangest oppover, som for salt, teller for mye tyngst.
6. Hele retten vurderes. Blir den mer enn 7 % større, mindre eller mer energirik enn beregnet, prøves andre mengder på
   enkeltlinjer, og den endringen som hjelper mest, tas først. Det blir raskt dyrere etter det, og over 12 % velges
   heller et tungvint mål. Har retten flere væsker, gjelder det samme for væsken samlet.

Runde steg for vekt og volum (g eller ml):

| Mengde | Fineste vanlige steg |
|---|---|
| under 5 | 0,5 |
| 5–20 | 1 |
| 20–100 | 5 |
| 100–250 | 10 |
| 250–500 | 25 |
| 500–1000 | 50 |
| 1000–2000 | 100 |
| over 2000 | 250 |

Finere steg brukes bare når toleransen krever det. Skjemål går i ¼ ts (⅛ for de minste mengdene) og ½ ss. Blader og
andre små ting (inntil 5 g stykket) går mot nærmeste fem over 10 og nærmeste ti over 30. Egg, plater og fileter gjør det
ikke. Det som er `whole`, deles bare i en rett med `precision`, også når én hel er mer enn toleransen. Under 1 g veies
ikke, og under 5 ml måles i skje.

**Grønnsaker og frukt i volum** («7 dl hakket squash») vises i antall («1½ squash, hakket») når varen har `counts` med
`stk`, vekten per stykk og per volum er kjent, og antallet er innenfor toleransen og høyst 20 % unna volumet. Ellers blir de i
volum. Det gjelder ikke linjer i gram, 60 ml eller mindre, saft, bakst, hermetiske, frosne og kokte varer, ting på 5 g eller mindre, eller
noe der en del er tatt bort («uten frø»). Ved oppskriftens eget porsjonstall er mengden, næringen og prisen som før, og
leseren kan bytte til oppskriftens volum.

**Saften av en frukt** («saft av ½ lime») vises i hele, halve og kvarte frukter når det går opp, ellers i skje eller
milliliter, aldri i gram. Et notat som teller frukten, vises bare sammen med antallet.

Et intervall («200–250 g») beholdes, med samme mål i begge ender og aldri i hele pakninger. Høyeste verdi brukes i beregningene, som ellers.

## Hvor mengdene brukes

`shownQuantities` i `apps/web/src/lib/practical-quantities.ts` er den eneste veien fra oppskrift til visning. Den gir
linjene, notatene og stegene for ett porsjonstall, og én faktor per linje som næring, miljø og pris følger. Bytter leseren
enhet, er den fysiske mengden den samme. Matlagingsmodusen får porsjoner, kaloritall og innstilling i adressen, og en
planlagt rett får porsjonene fra kalenderen. Skårene bygger på oppskriftens egne mengder og endres ikke av porsjonstallet.

Leseren kan velge «Nøyaktige mengder» under Konto. Da regnes mengdene rett ut, med inntil tre siffer.

## Innkjøp

Handlelista (`recipeContributions` og `aggregateShoppingList`) starter med mengdene leseren ser i oppskriften. Behovet
fra alle rettene på handleturen legges sammen uavrundet, og først summen gjøres om til det man kjøper (`purchase.ts`):

- **`loose`:** hele stykker. En halv løk i to retter blir én løk.
- **`packs`:** hele pakninger. Finnes flere størrelser, velges den blandingen som gir minst til overs uten mange små.
- **Ingen av delene:** behovet i gram. Vi gjetter aldri på en pakning.
- Mangler det 5 % eller mindre (eller ingrediensens egen toleranse, når den er strengere), kjøpes det ikke en til.
- Blir 10 % eller mer av pakningen til overs, står behovet med: «1 pose à 500 g (du trenger 300 g)».
- Prisen på lista gjelder det man kjøper. Pris per porsjon i oppskriften gjelder fortsatt det man bruker.

Kryss på lista gjelder behovet per rett i gram, så de følger retten når den flyttes.

## Klassifisere en ingrediens

Nøkkelen er ingrediensens fil-id. Bare `name` og `basis` er påkrevd. Mangler noe, gjelder standarden for kategorien.

| Felt | Verdier | Spørsmålet å stille |
|---|---|---|
| `sensitivity` | `very_low` ±30 %, `low` ±20 %, `moderate` ±10 %, `high` ±5 %, `very_high` ±2 % | Hvor mye kan mengden avvike før en god kokk merker det? Det er en grense, ikke et mål |
| `tolerance` | `up` og `down`, som andel | Tåler retten mer, men ikke mindre? Går foran klassen |
| `counts` | enhet (`stk`, `fedd`, `blad` …) og `whole`, `half` eller `quarter` | Hva er den minste delen man gidder å bruke? |
| `weightFrom` | enhet og antall | Fra hvilket antall veier man heller enn å telle? |
| `weightBelow` | enhet, antall og `form` | Under hvilket antall er én hel for mye? Da veies den til nærmeste 5 g: «20 g egg, vispet» |
| `measure` | `count`, `weight`, `spoon`, `volume` | Er ett mål alltid best, uansett hva kilden bruker? |
| `pinchMl` | ml, høyst 0,6 | Er den så sterk at ⅛ ts er for mye når retten lages til få? Da vises den som «1 klype» under ⅛ ts, og tallet sier hvor mye en klype er |
| `strictSpoon` | `true` | Er den et hevemiddel? Da gjelder toleransen også under ⅛ ts |
| `leftover` | `none`, `low`, `medium`, `high` | Går resten av en oppskåret eller åpnet vare til spille? Basisvarer er `none` |
| `weighedDrained` | `true` | Ligger varen i væske som oppskrifter aldri regner med, som laken rundt fersk mozzarella? |
| `loose` | `true` | Kan den kjøpes enkeltvis? |
| `keeps` | `days` (`low`, `high`), `from` (`opened`, `bought`), `about` (`safety`, `quality`), `source`, `sourceRef`, `readAt`, `confidence` | Hvor lenge kan resten planlegges brukt? Utelates når kilden ikke gir et forsvarlig tall. Se [holdbarhet](holdbarhet-og-oppbevaring.md) |
| `packs` | `unit`, `netGrams` eller `netMl`, `drainedGrams`, `ean`, `checkedAt`, `basis` | Hvilke pakninger er vanlige, og er vekten kontrollert? |
| `basis` | `documented`, `judged` | Fra en kilde, eller faglig skjønn? |

En pakning som er `documented`, må ha strekkode, og vekten må stemme med prisraden. En pakning man ikke kjenner, oppgis
ikke. Hermetikk sammenlignes i avrent vekt når væsken helles av, og i netto vekt når den brukes.
Har pakningen `drainedGrams`, og verken oppskriften eller `weighedDrained` sier om væsken brukes, velges den ikke.
Er linjen i gram og pakningen i ml uten kjent tetthet, gjelder antallet når oppskriften selv teller pakninger («1 boks»).

### Faglige valg

Finn en lignende ingrediens i fila og følg den. Avvik fra standarden for kategorien trenger en grunn, og er grunnen ikke
opplagt, står den i `comment`.

| Type | Valg | Hvorfor |
|---|---|---|
| Salt, syre og det som er sterkt | `high`, +15/−25 % | For lite rettes ved bordet, for mye kan ikke tas ut. ±5 % treffer ikke noe skjemål |
| Hevemidler | `high`, ±15 %, `strictSpoon` | Virkningen følger mengden. De tas aldri i klype |
| Tørre krydder | `low`, ±25 %, `pinchMl: 0.3` | Et skjemål opp eller ned merkes knapt. En klype er 1/16 ts, også for salt og sterke krydder. Pepper holdes på skje, for så små vekter er tungvinte å veie |
| Grønnsaker | `low` eller videre, etter hvor mye stykkene varierer | En løk kan veie det dobbelte av en annen |
| Hermetikk | `low`, +25/−15 % (mais, sopp og kokosmelk −20 %), `leftover: high` | Resten av en åpnet boks blir ofte kastet, så hele bokser er verdt litt avvik oppover |
| Friske urter og salat | `very_low` (dill ±25 %), `leftover: high` | Mengden er smak og pynt |
| Olje og fett | `moderate`, olje ±25 % | Olje til steking tåler mye. I dressing strammes den inn i oppskriften |
| Mel, ris, pasta, kjøtt og fisk | `moderate` | De bærer retten og energien |

- **`packs`** bare når størrelsen er vanlig i norske butikker, og strekkoden og vekten er kontrollert. Varierer
  størrelsen mye, som for gulrot, potet og salat, utelates den. Ingredienser som dekker både fersk og frossen vare, får
  heller ingen.
- **`packs.unit`** følger varen, ikke antakelsen: les produktnavnet.
- **`loose`** bare for det man faktisk kan plukke ett av.

## Unntak i en oppskrift

| Felt | Bruk |
|---|---|
| `precision` | Bakst: ingen linje avviker mer enn 5 %, forholdet mellom ingrediensene holdes, og vekt går foran runde mål |
| `keepRatio` | Ingredienser som må følge hverandre, som mel og melk |
| `lines` | Egen klasse, toleranse, `exact` eller `wholeUp` (alltid hele, rundet opp, og bare det beregnede regnes som spist) for en ingrediens, med begrunnelse. Går foran `precision` |
| `fixedAmounts` | Ordrette utdrag der tallet ikke skal følge porsjonene |

## Tall i notater og steg

Skriv mengder med enhet («1,5 liter vann», «eller 2 små auberginer»). Da følger de porsjonene. Er mengden den samme
som på ingredienslinjen, vises linjens mengde. Har flere linjer samme mengde, gjelder den
som er nevnt nærmest. Tid, temperatur, størrelse, «per filet» og blandingsforhold
(«1 ss eddik per 2 dl») står fast. Stopper testen på et tall, gjøres teksten tydeligere, eller utdraget føres i `fixedAmounts`. Antall bokser i
notatet vises bare ved oppskriftens eget porsjonstall. Ellers regnes det ut fra `packs`.

## Legge til en ny oppskrift

Oppskriften kan publiseres uten, for da gjelder standarden for kategorien. Kunnskap gjør dette når den er på `main`:

1. Kjør `pnpm mengder:rapport <del av tittelen>`. Linjer merket «ikke klassifisert» får egenskaper i `ingredients.json`.
2. Er retten bakst, settes `precision`. Pynt, smak og annet som ikke påvirker deigen, får egne `lines`.
3. Må noe følge hverandre utenom bakst, som olje og eddik i en dressing, brukes `keepRatio`. Blir noe igjen i skålen,
   som egg til panering, brukes `wholeUp`.
4. Les steg og notater. Et tall som ikke skal følge porsjonene, og som testen ikke kjenner igjen, føres i `fixedAmounts`.
   Endres teksten senere, må utdraget følge med.
5. Les mengdene til 1, 2, 3, 5, 6, 8 og 12 som en kokk: Kan de måles? Er noe for sterkt, for løst eller delt i noe man ikke
   deler? Rett verdien når grensen er feil. Er grensen riktig og mengden likevel rar, er det motoren: meld det til Dev.
6. Kjør `pnpm vitest run apps/web/src/data/quantity-rules.test.ts`, og lever i en PR med uavhengig kontroll. Kontrolløren
   sjekker pakningene mot kilden og leser rapporten på samme måte.

## Justere motoren

Tallene som veier hensynene mot hverandre, er `COST`, `LEFTOVER_COST` og stegene i `candidates.ts`, og `BALANCE` i
`engine.ts`. Endre ett om gangen, og sammenlign `pnpm mengder:rapport --ut <fil>` før og etter. Eksemplene fra
bestillingen (auberginepannen ganget med 2,6) er tester og skal fortsatt gå opp.

## Kontekst fra ukeplanen

`practicalQuantities` tar imot en valgfri kontekst. `leftoverIsUsed` sier at resten av en vare alt har et bruk, så en
halv squash kan stå i stedet for å rundes opp. Motoren slår aldri opp lager eller plan selv. Den som sender
konteksten, må lagre den sammen med retten, ellers kan en planlagt rett endre seg i bakgrunnen.

## Kjente begrensninger

- Appen viser g, ml, ts, ss og stk. Desiliter brukes ikke, selv om det er vanlig i norske oppskrifter.
- Salt og syre har noe videre toleranse enn 5 %, fordi ⅓ og ⅔ ts ikke finnes i vanlige skjesett.
- Skaleringen er lineær. Krydder, salt og kokevann i store mengder justeres ikke ekstra.
- Steketid og størrelse på formen endres ikke med porsjonstallet.
- Handlelista viser pakninger bare for ingredienser med `packs`. Prisraden kjenner ofte en pakningsvekt, men ikke om
  varen selges i boks, pose eller løsvekt, og ikke om pakningen er vanlig.
- En linje uten kjent vekt kan ikke byttes til gram.
- Noen få mengder i bakst til 1–4 porsjoner er mindre enn det minste målet på et kjøkken. Da vises det minste målet.
