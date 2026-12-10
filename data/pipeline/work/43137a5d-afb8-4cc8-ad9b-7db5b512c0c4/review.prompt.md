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
Falafel (4 porsjoner, 11 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Falafel (src-wikibooks-cookbook).

Skårer:
### health = 89.3/100 (confidence 73 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 31.4, vekt 35 %); Uheldig næringsbelastning (bidrag 31.6, vekt 35 %); Makroprofil/forholdstall (bidrag 18.6, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.8, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 11 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 67.8/100 (confidence 60 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.5, vekt 28 %); Arealbeslag (bidrag 7.9, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 9.6, vekt 11 %); Vannbruk (bidrag 3.0, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.1, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 11 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 91 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 11 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.

### ethics = 84.4/100 (confidence 74 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 89.3, vekt 30 %); Miljø (rett) (bidrag 67.8, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 10 av 11 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Falafel er en helt plantebasert rett av kikerter, løk, hvitløk, persille og krydder som formes til baller og stekes. Den får en helseskår på 89/100, en miljøskår på 68/100, full dyrevelferdsskår (100/100) fordi den ikke inneholder animalske ingredienser, og en samlet etikkskår på 84/100. Kikerter og grønnsaker gir en god næringsprofil. Frityroljen er ikke tallfestet og teller ikke med, så den ferdig stekte retten er fetere enn tallene viser.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (10 av 11 linjer fikk masse; massedekning 91 %). Helse (89,3; konfidens 73 %) bygger på massevektet næringsprofil per 100 g fra Matvaretabellen, med delskårer gunstig næringstetthet (35 %), uheldig næringsbelastning (35 %), makroprofil (20 %) og kostråd-samsvar (10 %). Miljø (67,8; konfidens 60 %) er massevektet intensitet fra Poore & Nemecek m.fl. med klimagass, areal, pesticid/økotoksisitet, vann, biodiversitet og eutrofiering/forsuring. Dyrevelferd (100; konfidens 91 %) er en faktisk vurdert 100 fordi retten er helt plantebasert. Etikk (84,4; konfidens 74 %) er 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; med dyrevelferd = 100 blir velferdsleddet 1. Kajennepepper låner næring fra chilipulver (ADR 0130). Frityroljen er merket som uspesifisert mengde og inngår ikke i beregningen.
Forbehold: Skårene er beregnet fra rå råvarer; den ferdig stekte retten kan avvike (vanntap, fettopptak, stoffer dannet ved steking). | Frityroljen er ikke tallfestet (uspesifisert mengde), så fettopptaket ved steking er ikke med i skårene – den ferdige retten er fetere enn de rå råvarene tilsier. | 10 av 11 ingredienslinjer fikk masse; den uløste linjen inngår ikke, og det senker confidence. | Kajennepepper har ingen egen oppføring i Matvaretabellen og låner næring fra chilipulver (lavere sikkerhet). | Helsevurderingen er heuristisk nutrient profiling, ikke en validert medisinsk vurdering; tersklene er foreløpige. | Miljøskåren mangler ennå norsk logistikk, sesong og kjølekjede (gjelder alle oppskrifter likt).

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Ubrukt utstyr/beholder: Kniv: Én samlet retting av stegene og utstyrslista som løser alle åtte utstyrsproblemene i falafelen ved neste kjøring: Kjøkkenvekt, Måleskjeer og Liten skål fjernes (ikke brukt; mengdene måles i stegene uten egen skål). Kniv, Skjærefjøl, Stekespade og Tallerken med husholdningspapir beholdes fordi de faktisk trengs (hakking, snu ballene, avrenning etter frityr), og nevnes nå én gang i stegene. Stegene er ellers uendret fra kilden; avrenningssteget gjør bare tallerkenens bruk eksplisitt. «Form massen til baller» må komme etter at massen er laget, så rekkefølgen beholdes (problemet om feilplassert steg er en falsk alarm). Kontroll: Stegene er de samme som kildens, på korrekt bokmål; endringene gjør bare bruken av kniv og skjærefjøl (hakking), stekespade (snu ballene) og tallerken med husholdningspapir (avrenning) eksplisitt, uten nye ingredienser eller mengder. Kjøkkenvekt, måleskjeer og liten skål brukes ikke i noe steg og er overflødige, så det er riktig å fjerne dem. Rekkefølgen er fornuftig og uendret.
- Uklar/uspesifisert mengde (linje 11): Pitabrød «til servering» i falafel. Regel de91d7cf (svar 1, tillatelse standard_portion): én kildebelagt standardporsjon per person, regnet ut av koden fra Matvaretabellen (pitabrød 75 g per stk). Tallet er kodens utregning, ikke et anslag. Kontroll: Godkjent. Linjen (pitabrød «til servering», uten mengde) er dekket av avgjort regel de91d7cf (valg 1, tillatelse standard_portion, scope pitabrod). Tallet er ikke satt etter skjønn: payload.standardPortion er kodens utregning, 75 g per stk × 4 porsjoner = 300 g. Porsjonsvekten stemmer med ingrediensens gramPerPiece 75 og beviset «Standardvekt per stykk 75 g/stk» fra Matvaretabellen (05.188 «Pitabrød, fint, kjøpt»), og oppskriften har servings = 4. Notatet «til servering» beholdes, og forhåndsvisningen viser bare endringen på linje 10.
