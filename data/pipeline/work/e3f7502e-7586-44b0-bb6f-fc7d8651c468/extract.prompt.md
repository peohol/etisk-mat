# Oppgave (versjon recipe-extraction@0.2.0)
Du trekker ut de strukturerte FAKTAENE i en oppskrift fra råinnhold, og produserer JSON
som validerer mot ExtractedRecipe-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.
- Behold KILDESPRÅKET og kildens ordlyd i ingredienslinjer og trinn – ikke oversett, ikke omskriv.
- Ta KUN med fakta: tittel, ingredienslinjer, trinn (handlingene i fremgangsmåten), porsjoner,
  total tid i minutter og kategori når kilden oppgir det.
- Ingredienser som kun nevnes i fremgangsmåten (ikke i kildens ingrediensliste) er også fakta:
  ta dem med som egne ingredientLines med kildens ordlyd (f.eks. "lasagneplater", "revet ost"),
  etter kildens egne linjer.
- Er kildens ingrediensliste delt i navngitte deler (f.eks. saus/fyll/topping), gjengi delene i
  "ingredientSections" med kildens navn. Flatet ut skal seksjonene gi NØYAKTIG samme linjer i
  samme rekkefølge som "ingredientLines". Uten slik inndeling utelates feltet.
- ALDRI ta med beskrivende prosa, anekdoter, historier, kommentarer, ernæringspåstander eller
  bildetekster – slikt er opphavsrettslig vernet og skal ikke inn i datasettet (ADR 0051).
- Finnes det ikke en komplett oppskrift i innholdet (både ingredienser og trinn), svar med JSON-
  objektet {"error": "ingen komplett oppskrift funnet"} i stedet.

## Utdata
Returner KUN ett JSON-objekt med feltene:
  "title" (streng, kildens tittel uendret),
  "language" (BCP 47-kode for kildespråket, f.eks. "en" eller "nb"),
  "ingredientLines" (liste av strenger, én per ingredienslinje, kildens ordlyd),
  "ingredientSections" (valgfri liste av {"name"?: streng, "lines": strenger} – kun når kilden
    deler ingredienslisten i deler; name utelates for linjer før første overskrift),
  "steps" (liste av strenger, kun handlingene),
  "servings" (heltall, valgfri), "totalTimeMinutes" (heltall, valgfri),
  "category" (streng, valgfri, kildens ordlyd),
  "sourceUrl" (nøyaktig "https://www.etiskmat.no/egne-oppskrifter/lasagne").

## Kilde-URL
https://www.etiskmat.no/egne-oppskrifter/lasagne

## Råinnhold
Lasagne
4 porsjoner

Sett ovnen på 225 °C.

Tomatsaus

* 1 pakke vegansk kjøttdeig
* 1 løk
* 2 hvitløksfedd
* 1 gulrot
* 400 g hermetiske tomater
* 2 ss tomatpuré
* 4 ss misopaste
* 2 dl vann
* Masse basilikum
* Salt etter behov
* ½ teskje pepper
* Olivenolje til steking

1. Hakk løk og hvitløk. Riv gulrot.
2. Stek “kjøttdeig” for seg selv i litt olivenolje, og overfør til en beholder.
3. Stek løken i olivenolje. Fortsett å steke til den har fått mye farge, ca. 5 minutter.
4. Tilsett hvitløken og stek i et minutt til.
5. Tilsett tomatpuréen og stek i et minutt til.
6. Tilsett resten. La alt småkoke i 10 minutter, til den begynner å tykne.

Hvit saus

* 2 ss smør
* 3 ss hvetemel
* 6 dl melk
* 5 ss revet parmesan
* 1 ts salt
* 0.5 ts pepper
* 0.5 ts muskattnøtt

1. Riv parmesanost og muskattnøtt, og mal pepper. Smelt smør og rør inn mel. Ikke la det brunes.
2. Tilsett en liten mengde melk under omrøring og rør til det blir en jevn paste.
3. Tilsett ⅓ av den resterende melken og rør til konsistensen blir jevn.
4. Tilsett resten av melken, og rør til sausen tykner og begynner å boble.
5. Tilsett ost og krydder.

Avsluttende tilbereding

1. Start og slutt med et lag hvit saus.
2. Legg på lasagneplater, rød saus, hvit saus, lasgneplater osv.
3. Dryss ost oppå det siste laget med hvit saus.
4. Stek i 25 minutter, midt i ovnen på over- og undervarme.
5. La kjøle seg ned i 20 minutter før servering.
