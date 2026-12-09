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
Gazpacho (4 porsjoner, 13 ulike ingredienser).

## Evidenspakke
Kilde: Cookbook:Gazpacho (src-wikibooks-cookbook).

Skårer:
### health = 78.2/100 (confidence 57 %, health-recipe@1.3.0)
  Rettens helseskår (health-recipe@1.3.0, nutrient profiling + kostråd-matgruppe) fra massevektet næringsprofil per 100 g (100 av 100 databærende vektpoeng dekket).
  Delskårer: Gunstig næringstetthet (bidrag 20.0, vekt 35 %); Uheldig næringsbelastning (bidrag 34.5, vekt 35 %); Makroprofil/forholdstall (bidrag 15.8, vekt 20 %); Kostråd-samsvar (matgruppe) (bidrag 7.9, vekt 10 %)
  Forbehold: Beregnet fra rå råvarer. Den ferdig tilberedte retten kan være sunnere eller mindre sunn enn de uprosesserte råvarene (vanntap/fettopptak, proteinendringer, stoffer dannet ved steking/grilling). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Næringsstoffer brukt: kcal, g_protein, g_fat, g_carbohydrate, g_fiber, g_saturated_fat, g_salt, g_total_sugar, g_sugar, g_added_sugar, mg_iron, mg_zinc, mg_calcium, mg_magnesium, mg_potassium, µg_folate, µg_b12, µg_vitamin_d, mg_vitamin_c, mg_vitamin_e, µg_vitamin_a_rae, µg_iodine, µg_selenium. | Ikke vurdert (heuristisk nutrient profiling, ikke en validert helsevurdering; gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): matrise og prosessering, biotilgjengelighet og interaksjoner, utfallsdata for matgruppen. | Heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering. Terskler er foreløpige.

### environment = 74.4/100 (confidence 46 %, environment-recipe@1.1.0)
  Rettens miljøskår (environment-recipe@1.1.0) fra massevektet intensitet (90 av 90 vektpoeng dekket).
  Delskårer: Klimagassutslipp (bidrag 20.8, vekt 28 %); Arealbeslag (bidrag 13.5, vekt 17 %); Pesticid- og økotoksisk belastning (bidrag 7.9, vekt 11 %); Vannbruk (bidrag 5.0, vekt 11 %); Biodiversitet og avskoging (bidrag 17.8, vekt 22 %); Eutrofiering og forsuring (bidrag 9.6, vekt 11 %)
  Forbehold: Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Ikke vurdert ennå (gjelder alle oppskrifter likt, så det trekker ikke ned sikkerheten): norsk logistikk, sesong og kjølekjede.

### welfare = 100.0/100 (confidence 71 %, welfare-recipe@2.0.0)
  Rettens dyrevelferd (welfare-recipe@2.0.0): helt plantebasert rett – ingen direkte dyrevelferdsbelastning fra animalske ingredienser, så skåren er en faktisk vurdert 100.
  Delskårer: Plantebasert rett (bidrag 100.0, vekt 100 %)
  Forbehold: Dyrevelferdsskåren uttrykker i hvilken grad retten unngår eller begrenser direkte dyrevelferdsbelastning fra animalske ingredienser. En helt plantebasert rett får 100. Animalske ingredienser trekker ned etter kaloriandel og vurdert produksjonsvelferd (kalorivektet potensmiddel, r = 0,5). | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Noen ingredienslinjer kunne ikke løses fullt ut; det senker sikkerheten i den plantebaserte vurderingen.

### ethics = 83.8/100 (confidence 57 %, ethics-recipe@2.0.0)
  Rettens etikkskår (ethics-recipe@2.0.0): vektet geometrisk middel av helse/miljø/dyrevelferd (0,30/0,35/0,35).
  Delskårer: Helse (rett) (bidrag 78.2, vekt 30 %); Miljø (rett) (bidrag 74.4, vekt 35 %); Dyrevelferd (rett) (bidrag 100.0, vekt 35 %)
  Forbehold: Sammenstilling av rettens delskårer med vedtatt formel: 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35. | Manglende data holder ikke oppskriften tilbake: retten vises uansett, men skår/confidence reflekterer hvor mye som faktisk er kildebelagt. | Ufullstendig masse: 12 av 17 linjer fikk masse; uløste linjer inngår ikke. | Helt plantebasert rett: dyrevelferd = 100, så velferdsleddet i etikkformelen blir 1 (ingen velferds-cap).

Forklaring (kort): Gazpacho er en kald, helt plantebasert grønnsaksrett. Den får god helseskår (78/100) og miljøskår (74/100), full score på dyrevelferd (100/100) fordi den ikke bruker animalske råvarer, og en samlet etikkskår på 84/100. Noen av mengdene i oppskriften er upresise, så vi fikk regnet ut rundt 71 % av rettens vekt – tallene er derfor et godt, men ikke helt sikkert, estimat.
Forklaring (teknisk): Skårene er beregnet med health-recipe@1.3.0, environment-recipe@1.1.0, welfare-recipe@2.0.0 og ethics-recipe@2.0.0 over rettens masse-løste ingredienser (massedekning 71 %; 12 av 17 linjer fikk masse). Helse (78,2; konfidens 57 %) bygger på massevektet næringsprofil per 100 g med delskårene Gunstig næringstetthet (vekt 35 %), Uheldig næringsbelastning (vekt 35 %), Makroprofil/forholdstall (vekt 20 %) og Kostråd-samsvar matgruppe (vekt 10 %). Miljø (74,4; konfidens 46 %) er massevektet intensitet med delskårene Klimagassutslipp (28 %), Arealbeslag (17 %), Biodiversitet og avskoging (22 %), Pesticid-/økotoksisk belastning (11 %), Vannbruk (11 %) og Eutrofiering/forsuring (11 %). Dyrevelferd (100,0; konfidens 71 %) er en faktisk vurdert 100 fordi retten er helt plantebasert. Etikk (83,8; konfidens 57 %) er det geometriske middelet 100 × (Helse/100)^0,30 × (Miljø/100)^0,35 × (Dyrevelferd/100)^0,35; siden dyrevelferd = 100 blir velferdsleddet 1 (ingen velferds-cap). Tall og delskårer er uendret fra skåringssteget; forklaringen legger ikke til nye vurderinger.
Forbehold: Skårene er beregnet fra rå råvarer; den ferdige retten kan avvike noe fra de uprosesserte råvarene. | Ufullstendig masse: 12 av 17 ingredienslinjer fikk masse, og uløste linjer inngår ikke i beregningen. Det senker konfidensen, særlig for miljø (46 %). | Helsevurderingen er heuristisk nutrient profiling – ikke en validert medisinsk helsevurdering, og tersklene er foreløpige. | Delskårer uten kildegrunnlag for noen oppskrift (helse: matrise/prosessering, biotilgjengelighet, utfallsdata; miljø: norsk logistikk, sesong og kjølekjede) er holdt utenfor og vises som ikke vurdert – de trekker ikke ned sikkerheten.

Beskjeder fra redaksjonen (forrige vurderingsrunde) – kontroller at de er fulgt:
- Valgfri ingrediens (linje 1): Loff i selve suppen er tradisjonell i gazpacho og står med 50 g i den tolkede linjen; kilden merker den bare som valgfri («kan sløyfes for en tynnere suppe»). Riktigst er å beholde den som fast ingrediens med samme mengde (ingen ny tallverdi), og bytte notatet til «til suppen» så det skiller linjen fra loffen til garnityr. Fjerning ville gitt en annen rett enn kilden beskriver som standard. Kontroll: Mengden 50 g står allerede på linjen (tolket fra kilden), så ingen ny tallverdi innføres; forslaget gjør bare loffen til fast ingrediens, slik den brukes i blender-steget og i kildens standardversjon av gazpacho. Notatet «til suppen» skiller linjen tydelig fra loffen til garnityr. Merk: forberedelsessteget sier fortsatt «(kan sløyfes for en tynnere suppe)», som kan ryddes ved en senere stegretting.
- Valgfri ingrediens (linje 9): Nytt forslag etter at forrige ble utdatert (loff-rettingen i samme oppskrift ble lagret først). Uendret faglig: notatet «¼ chili» gir 0,25 stk direkte fra linjens tekst, og chili brukes i blender-steget, så linjen gjøres fast i stedet for valgfri. Kontroll: Riktig handling: linjens egen tekst («¼ chili») gir mengden 0,25 stk direkte, uten anslag. Chili brukes eksplisitt i blender-steget, så det er riktig å gjøre linjen fast i stedet for å fjerne den. Forhåndsvisningen endrer bare denne linjen og ingen steg eller utstyr.
