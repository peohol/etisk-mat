# Oppgave (versjon skeptic-review@0.1.0)
Du er en skeptisk kvalitetsrevisor. Angrip evidenspakken for denne oppskriften og let etter svakheter.
Produser JSON som validerer mot SkepticReview-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.
- Du skal IKKE hente nye kilder. Vurder kun det som ligger i evidenspakken.

## Let spesifikt etter
- svak eller feilprioritert kildebruk (jf. kildehierarkiet)
- sannsynlige merge-feil i ingrediensidentitet
- oversettelsesfeil
- ugyldige enhetskonverteringer
- overtolkning av observasjonelle studier
- skjult usikkerhet og confidence som er høyere enn dekningen tilsier
- konflikt mellom kilder
- logiske feil i etikk-/skåringssammenslåing
- tall som ser mer presise ut enn grunnlaget tillater

## Statusregler
- 'pass': ingen kritiske funn og ingen publiseringsblokkere.
- 'pass_with_warnings': kun ikke-kritiske funn; ingen publiseringsblokkere.
- 'fail': minst ett kritisk funn ELLER én publiseringsblokker. Røde flagg MÅ gi 'fail'.

## Subjekt (oppskrift)
Caprese-salat (2 porsjoner, 6 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Caprese Salad (src-wikibooks-cookbook).

Skårer:
### health = 74.3/100 (confidence 17 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 22.1, vekt 35 %); Uheldig næringsbelastning (bidrag 35.0, vekt 35 %); Makroprofil/forholdstall (bidrag 10.0, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.2, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 2 av 6 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 73.1/100 (confidence 31 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (60 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 28.1, vekt 28 %); Arealbeslag (bidrag 21.6, vekt 17 %); Vannbruk (bidrag 9.6, vekt 11 %); Eutrofiering og forsuring (bidrag 13.9, vekt 11 %); Pesticid- og økotoksisk belastning (bidrag 0.0, vekt 11 %); Biodiversitet og avskoging (bidrag 0.0, vekt 22 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 2 av 6 linjer fikk masse; uløste linjer inngår ikke. | Pesticid- og økotoksisk belastning: Krever økotoksisitetsbevis (CTUe) for retten. | Biodiversitet og avskoging: Krever avskogings-/biodiversitetsbevis – ikke tilgjengelig ennå. | Vi har data for bare deler av dette, så vurderingen er ufullstendig. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

Forklaring (kort): Caprese-salat er en enkel rett av tomat, mozzarella og frisk basilikum, dryppet med olivenolje og balsamicoeddik. Ut fra de to ingrediensene vi har mengde på (tomat og mozzarella) får retten en helseskår på 74/100 og en miljøskår på 73/100. Tallene er usikre: olje, balsamico, basilikum og krydder er oppgitt «etter smak» uten mengde og teller ikke med, og dyrevelferd for mozzarellaen er ikke vurdert ennå. Skårene bør derfor leses som et grovt anslag.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0 og environment-recipe@1.1.0 over de masse-løste ingredienslinjene (2 av 6 linjer fikk masse: tomat og mozzarella; de fire «etter smak»-linjene er uspesifiserte og inngår ikke). Helse (74,3; konfidens 17 %) bygger på massevektet næringsprofil per 100 g med delskårer gunstig næringstetthet (bidrag 22,1, vekt 35 %), uheldig næringsbelastning (bidrag 35,0, vekt 35 %), makroprofil/forholdstall (bidrag 10,0, vekt 20 %) og kostråd-samsvar for matgruppe (bidrag 7,2, vekt 10 %). Miljø (73,1; konfidens 31 %) er massevektet intensitet med klimagassutslipp (bidrag 28,1, vekt 28 %), arealbeslag (bidrag 21,6, vekt 17 %), vannbruk (bidrag 9,6, vekt 11 %) og eutrofiering/forsuring (bidrag 13,9, vekt 11 %); pesticid-/økotoksisk belastning (vekt 11 %) og biodiversitet/avskoging (vekt 22 %) bidrar 0 fordi bevis mangler, og det er hovedgrunnen til den lave miljø-confidensen. Dyrevelferd og etikk er ikke beregnet: mozzarellaen er en meieri-ingrediens som krever manuell velferdsvurdering.
Forbehold: Bare 2 av 6 ingredienslinjer har mengde (tomat og mozzarella). Olje, balsamicoeddik, basilikum og krydder er oppgitt «etter smak» uten mengde og inngår ikke i skårene – derfor er massedekningen lav og confidence lav. | Dyrevelferd og samlet etikkskår er ikke beregnet. Mozzarella er en meieri-ingrediens som må velferdsvurderes manuelt før en etikkskår kan settes. | Miljøskåren mangler bevis for pesticid-/økotoksisk belastning og biodiversitet/avskoging, som derfor bidrar 0; skåren er ufullstendig. | Helsevurderingen er heuristisk nutrient profiling, ikke en validert medisinsk vurdering; tersklene er foreløpige. | Skårene er regnet fra rå råvarer og bør leses som et grovt anslag.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Uklar/uspesifisert mengde (linje 3): Linjen sier «ca. ¾ av tomatens vekt». Regel 52df4004 (grants relative_quantity) sier at koden regner ut relative mengder fra standardvekten til den andre ingrediensen. Mengden er derfor ¾ av standardvekten for 1 middels tomat (linje 0), regnet ut av koden. Kontroll: Godkjent. Linjens eget notat «ca. ¾ av tomatens vekt» viser entydig til linje 0 (Tomat, 1 stk middels). Regel 52df4004 er avgjort av redaksjonen, gjelder mozzarella og gir lov til relative_quantity. Tallet kommer fra koden (derivedQuantity, method relative_quantity), ikke fra agenten: 0,75 × 95 g = 71,25 g, avrundet til 71 g. De 95 g/stk er tomatens kildebelagte standardvekt fra Matvaretabellen (06.754 «Tomat, uspesifisert, rå», gramPerPiece 95). Agenten foreslo nøyaktig kodens tall i gram, og notatet er beholdt. Skårendringene stopper ikke godkjenningen. At helse faller litt, er en naturlig følge av at 71 g ost tas med. At dyrevelferd og etikk går fra 100/82,5 til ingen skår, betyr at et animalsk produkt nå teller med uten velferdsdata. Det er mer ærlig enn før, da osten ble utelatt og dyrevelferd sto på 100. Det er et datahull, ikke en feil i mengden. Kandidaten kjøres på nytt (requeue), så skårene beregnes på nytt i pipelinen.
- Uklar/uspesifisert mengde (linje 6): Regel 02565d9c (grants accept_unspecified) sier at valgfritt krydder uten mengde beholdes som «etter smak», uten mengde og ikke valgfritt, og regnes ikke med i skårene. Etter #559 gjør accept_unspecified linjen ikke-valgfri og setter «etter smak» foran det eksisterende notatet «eller oregano og pepper». Kontroll: Godkjent. Regel 02565d9c sier at valgfritt krydder uten mengde beholdes som «etter smak», uten mengde, og ikke regnes med i skårene. Forslaget (accept_unspecified, note «etter smak») er en lovlig handling for dette problemet. Linje 5 (Italiensk krydder) har allerede unspecifiedQuantity=true, så handlingen kan brukes. Forhåndsvisningen i payload viser ingen endring (før = etter, fortsatt valgfri). Den er beregnet av utrullingen fra før PR #559 (edc6deb, merget 04:13, oppgaven ble opprettet 04:13:41) og er derfor utdatert. Jeg leste koden som vil anvende forslaget, i origin/main (packages/domain/src/reviewResolutionPlan.ts, case accept_unspecified). Den setter unspecifiedAccepted=true og optional=false. Notatet «eller oregano og pepper» er ikke en fast formulering og begynner ikke med «etter smak», så det blir «etter smak, eller oregano og pepper». Det eksisterende alternativet beholdes. Linjen er fortsatt uten mengde og inngår dermed ikke i mengdebaserte skårer. Dette oppfyller regelen og retter det som førte til at forrige forslag ble avvist. Forbehold: resultatet forutsetter at neste kjøring bruker main etter edc6deb. Ved re-kjøring må dere kontrollere at linjen faktisk er blitt ikke-valgfri og har notatet «etter smak, eller oregano og pepper».
