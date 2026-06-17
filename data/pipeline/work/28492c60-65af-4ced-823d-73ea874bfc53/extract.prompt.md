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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Tabbouleh_I").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Tabbouleh_I

## Råinnhold
__NOTOC__
{{Recipe summary
| Category = Salad recipes
| Servings = 8
| Difficulty = 2
}}

{{recipe}}

This '''tabbouleh''' is great as a salad, or as a meal in itself. Eat it with lots of falafel!

== Ingredients ==
*1 [[Cookbook:Cup|cup]] (240 [[Cookbook:Milliliter|ml]]) [[Cookbook:Bulgur|bulgur]] [[Cookbook:Wheat|wheat]] (medium grind)
*½ cup (120 ml) [[Cookbook:Olive oil|olive oil]]
*½ cup (120 ml) [[Cookbook:Lemon Juice|lemon juice]]
*1 [[Cookbook:Tablespoon|tbsp]] [[Cookbook:Salt|salt]]
*Ground [[Cookbook:Pepper|black pepper]]
*1 bunch [[Cookbook:Parsley|parsley]] (Italian or curly)
*½ green [[Cookbook:Bell Pepper|bell pepper]] (optional)
*½ red bell pepper (optional)
*Sliced ripe [[Cookbook:Olive|olives]] (optional)
*1 dash of ground [[Cookbook:Nutmeg|nutmeg]] (optional)
*2–3 ripe [[Cookbook:Tomato|tomatoes]] (optionally peeled)

== Procedure ==
# Cover the wheat in [[Cookbook:Boiling|boiling]] water and let stand for 5 minutes; drain.
# Stir in lemon juice, oil, salt, and pepper to wheat. Refrigerate while the rest of the vegetables are being chopped.
# Core and finely [[Cookbook:Chopping|chop]] the bell peppers.
# Remove the larger stems from the parsley and finely chop.
# Drop the tomatoes in boiling water for 20 seconds, then run under cold water, and the skins peel off easily.
# Quarter the tomatoes and discard seeds. Chop finely.
# Mix all vegetables along with olives and nutmeg into the wheat.
# Refrigerate at least 4 hours.

[[Category:Recipes using bulgur]]
[[Category:Recipes using lemon juice]]
[[Category:Recipes using parsley]]
[[Category:Recipes using mint]]
[[Category:Duplicate recipes]]
[[Category:Middle Eastern recipes]]
[[Category:Recipes_with_metric_units]]
[[Category:Recipes for tabbouleh]]
[[Category:Recipes using red bell pepper]]
[[Category:Recipes using green bell pepper]]
