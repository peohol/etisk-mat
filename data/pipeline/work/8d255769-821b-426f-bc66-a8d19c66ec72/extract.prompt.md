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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Salsa_(recipe)").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Salsa_(recipe)

## Råinnhold
__NOTOC__{{Recipe summary
| Category = Sauce recipes
| Difficulty = 1
}}

{{recipe}} | [[Cookbook:Cuisine of Mexico|Mexican cuisine]] | [[Cookbook:Tex-Mex cuisine|Tex-Mex cuisine]]

==Ingredients==

* 1 can (14–16 [[Cookbook:Ounce|oz]]) of peeled, diced [[Cookbook:Tomato|tomatoes]]
* 1 bunch of fresh [[Cookbook:Cilantro|cilantro]] (aka coriander leaf, Mexican parsley)
* 3–6 fresh [[Cookbook:Serrano chili|serrano chili]] peppers (the more the spicier; start with 3)
* ½ fresh finely [[Cookbook:Chopping|chopped]] [[Cookbook:Onion|onion]]
* 1 [[Cookbook:Teaspoon|tsp]] [[Cookbook:Salt|salt]]
* 1 [[Cookbook:Pinch|pinch]] of [[Cookbook:Pepper|pepper]] and/or [[Cookbook:Garlic|garlic]] to taste (optional)

== Equipment ==

* [[Cookbook:Blender|Blender]] or [[Cookbook:Food Processor|food processor]]

==Procedure==

# Add onion to blender.
# Wash and chop the cilantro, removing only the very bottom of the stem. Add to blender.
# Wash and chop the chile peppers, then add to blender.
# Open the canned tomatoes, add to blender.
# Add the salt.
# Blend slowly, to thoroughly mix ingredients; do not completely blend.
# Serve chilled, with a meal, as a dip for corn tortilla chips, as a garnish, etc.

== Notes, tips, and variations ==

* Can be easily stored in a closed container in refrigerator for a week or ten days.
* Be very careful not to touch your eyes, nose, or mouth after chopping or handling the chili peppers, the pain can be intense. Wash your hands thoroughly after handling.

[[Category:Vegan recipes]]
[[Category:Mexican recipes]]
[[Category:Tex-Mex recipes]]
[[Category:Recipes using tomato]]
[[Category:Recipes using serrano chile]]
[[Category:Recipes using cilantro]]
[[Category:Recipes for salsa]]
