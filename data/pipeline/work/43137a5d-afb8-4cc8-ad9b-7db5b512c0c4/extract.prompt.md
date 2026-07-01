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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Falafel").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Falafel

## Råinnhold
{{Recipe summary
| Difficulty = 3
| Image = [[File:Bowl of falafel.jpg|300px]]
}}

{{recipe}}

'''Falafel''' is a fritter popular in Mediterranean cuisine.  It is typically fried, but may also be baked.  It always consists of one or more types of beans; usually [[Cookbook:Fava Bean|fava bean]]s or [[Cookbook:Chickpea|chickpea]]s. In some regional varieties [[Cookbook:Parsley|parsley]] is added too.

All other ingredients may vary, depending on flavor preferences or preparation technique.

==Ingredients==
* 2 [[cookbook:cup|cup]]s (480 [[cookbook:gram|g]]) [[cookbook:chickpea|chickpea]]s, drained
* 4 cloves of [[cookbook:garlic|garlic]], peeled and [[Cookbook:Slicing|sliced]]
* 4 [[Cookbook:Tablespoon|tablespoon]] parsley, [[Cookbook:Chopping|chopped]]
* 1 [[cookbook:onion|onion]], cut into chunks
* 1 [[cookbook:teaspoon|teaspoon]] (0.25 g) ground [[cookbook:coriander|coriander]]<ref>http://samfusionz-recipes.tripod.com/id127.html</ref>
* 1 teaspoon (0.75 g) ground [[cookbook:cumin|cumin]]
* 1 teaspoon (0.46 g) [[cookbook:cayenne pepper|cayenne pepper]]
* 1 teaspoon [[Cookbook:Baking Powder|baking powder]]
* 6 tablespoon [[Cookbook:Flour|flour]]
* ½ cup [[cookbook:vegetable oil|vegetable oil]] ([[w:sunflower|sunflower]] or [[w:corn oil|corn oil]]) for frying

==Procedure==
[[File:Falafel dinner.jpg|thumb|A dinner of falafel, pita and hummus|308x308px]]
#The night before, place the chickpeas in a bowl and cover with water (they will expand, so cover with at least a couple of inches). Drain, rinse, and dry before using. This will be about 4 cups' worth, all of which gets used.
#In a [[Cookbook:Food Processor|food processor]] or [[Cookbook:Blender|blender]] [[Cookbook:Puréeing|purée]] chickpeas. To the chickpeas add the other ingredients (except oil); process until well mixed.
#Shape into balls, using about 1 tablespoon for each.
#Heat oil in a medium [[Cookbook:Skillet|skillet]] over medium-high heat. Add balls, and brown on all sides.
#Serve with [[Cookbook:pita|pita]].

==References==
<references/>

[[Category:Recipes using chickpea]]
[[Category:Deep fried recipes]]
[[Category:Side dish recipes]]
[[Category:Recipes using baking powder]]
[[Category:Recipes using coriander]]
[[Category:Recipes using cayenne]]
[[Category:Recipes using wheat flour]]
[[Category:Recipes using ground cumin]]
[[Category:Recipes using vegetable oil]]
