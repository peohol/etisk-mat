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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Spicy_Tomato_Soup").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Spicy_Tomato_Soup

## Råinnhold
{{recipesummary|category=Soup recipes|servings=4|time=1 hour|difficulty=2}}
{{recipe}} | [[Cookbook:Cuisine of the United States|American cuisine]] | [[Cookbook:Vegetarian cuisine|Vegetarian Cuisine]] | [[Cookbook:Soups|Soups]]

==Ingredients==

* 4 [[Cookbook:Cup|cups]] [[Cookbook:Dice|diced]] [[Cookbook:Tomato|tomatoes]] (canned is fine)
* 4 cups [[cookbook:Cream|heavy cream]]
* 1 [[Cookbook:Teaspoon|tsp]] [[Cookbook:Sugar|sugar]]
* ½ tsp [[Cookbook:Pepper|ground white pepper]]
* ¼ tsp [[Cookbook:Salt|salt]]
* ¼ tsp [[Cookbook:Garlic Powder|granulated garlic]]
* ⅛ tsp [[Cookbook:Cayenne Pepper|cayenne]]

==Procedure==

# In a [[Cookbook:Blender|blender]] or [[Cookbook:Food Processor|food processor]], working in batches if necessary, [[Cookbook:Puree|puree]] tomatoes, cream, sugar, pepper, salt, garlic and cayenne.
# Transfer soup to a [[Cookbook:saucepan|saucepan]] and bring to a [[Cookbook:Boil|boil]] over high heat.
# Reduce heat and [[Cookbook:simmer|simmer]], stirring occasionally, until soup thickens, 20–30 minutes.
# Serve hot.

== Notes, tips, and variations ==

* Try [[Cookbook:Garnish|garnishing]] soup with cooked [[Cookbook:shrimp|shrimp]] or slices of [[Cookbook:sausage|andouille sausage]].

[[Category:Vegetarian recipes]]
[[Category:Recipes using tomato]]
[[Category:Recipes for soup]]
[[Category:Boiled recipes]]
[[Category:Recipes using heavy cream]]
[[Category:Recipes using cayenne]]
[[Category:Recipes using sugar]]
[[Category:Recipes using garlic powder]]
