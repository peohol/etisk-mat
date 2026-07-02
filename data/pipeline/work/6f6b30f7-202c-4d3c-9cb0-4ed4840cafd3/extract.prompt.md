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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Gazpacho").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Gazpacho

## Råinnhold
__NOTOC__{{Recipe summary
| Category = Soup recipes
| Difficulty = 2
}}

{{recipe}} | [[Cookbook:Cuisine of Spain|Cuisine of Spain]]

'''Gazpacho''' is a hearty [[Cookbook:Soup|soup]] that is served cold, making it a perfect way to cool down and replenish the body on a hot, summer day. This is the classic gazpacho recipe, but there are many other variations. Gazpacho is typically served along with the main course, or afterward. Some Spaniards serve it in a glass, as a beverage to accompany the meal.

==Ingredients==

=== Soup ===
* 2 [[Cookbook:Ounce|oz]] (50 [[Cookbook:Gram|g]]) 2–3 day-old white bread (optional—leave out for a thinner soup)
* 1 [[Cookbook:Pound|lb]] (450 g) [[Cookbook:Tomato|tomatoes]], skinned and quartered
* ½ lb (225 g) [[Cookbook:Bell Pepper|green bell peppers]], seeded and trimmed
* ½ [[Cookbook:Cucumber|cucumber]], peeled and cut in chunks
* 1 clove of [[Cookbook:Garlic|garlic]]
* ½ mild [[Cookbook:Onion|Spanish onion]], [[Cookbook:Chopping|chopped]]
* 1 [[Cookbook:Tablespoon|tbsp]] white or red [[Cookbook:Wine vinegar|wine vinegar]]
* 2 tbsp [[Cookbook:Olive Oil|olive oil]]
* ¼ [[Cookbook:Chiles|chile pepper]], seeds removed (optional)
* [[Cookbook:Cilantro|Cilantro]] (optional)
* ⅓ [[Cookbook:Pint|pt]] (2.4 [[Cookbook:Deciliter|dl]]) iced water
* [[Cookbook:Salt|Sea salt]]
* [[Cookbook:pepper|Black pepper]]
* Ice cubes

=== Garnish ===
* 1 tomato, skinned and diced fine
* ½ green bell pepper, diced fine
* ¼ peeled cucumber, diced fine
* bread

==Procedure==

=== Soup ===
# If using, tear up the bread, and soak it in water for 30 minutes. Squeeze it dry.
# [[Cookbook:Puréeing|Blend]] bread, tomatoes, bell peppers, cucumber, garlic, onion, vinegar, olive oil, chiles, cilantro, and water in a blender until roughly chopped. The soup should have texture and discernible vegetable bits, so do not chop too finely.
# Pour soup into a large bowl with some ice, and season to taste with salt and pepper.

=== Garnish ===
# Dice the bread, and [[Cookbook:Frying|fry]] it in a little olive oil until brown.
# [[Cookbook:Chopping|Chop]] the other vegetables finely.
# Serve all garnishes in separate little bowls on the table.

=== Serving ===
# Serve gazpacho chilled.
# Allow diners to sprinkle on their own toppings.
{{Wikipedia|Gazpacho}}

[[Category:Vegetarian recipes]]
[[Category:Spanish recipes]]
[[Category:Recipes using tomato]]
[[Category:Recipes for soup]]
[[Category:Boiled recipes]]
[[Category:Refrigerated recipes]]
[[Category:Recipes for gazpacho]]
[[Category:Recipes_with_metric_units]]
[[Category:Vegan recipes]]
[[Category:Recipes using green bell pepper]]
[[Category:Recipes using chile]]
[[Category:Recipes using cilantro]]
[[Category:Recipes using cucumber]]
[[Category:Recipes using bread]]
[[Category:Recipes using garlic]]

[[es:Artes culinarias/Recetas/Gazpacho andaluz]]
[[it:Libro di cucina/Ricette/Gazpacho]]
[[nl:Kookboek/Gazpacho]]
