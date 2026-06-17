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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Coleslaw_I").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Coleslaw_I

## Råinnhold
{{recipesummary|Salad recipes|servings=6|time=10 minutes|difficulty=1|Image=[[Image:Bowl'o'Coleslaw modified.jpg|300px]]}}
{{recipe}} | [[Cookbook:Salad|Salads]] 

==Ingredients==

* 4 [[Cookbook:Tablespoon|tablespoons]] [[Cookbook:Mayonnaise|mayonnaise]] or 2 [[Cookbook:Deciliter|dL]] [[Cookbook:Olive Oil|olive oil]]
* ¼&ndash;½ cup (about 50–100ml) [[Cookbook:Cider vinegar|cider vinegar]] (optional)
* 1 head white [[Cookbook:Cabbage|cabbage]]
* 1 medium red [[Cookbook:Onion|onion]], thinly [[Cookbook:Slicing|sliced]]

==Procedure==

# If adding cider vinegar, add it to the mayonnaise and mix together well.
# Slice or shred the cabbage, as coarsely or finely as desired. 
# In a large bowl, mix cabbage and onion together with mayonnaise.
# Set aside to allow the flavours to merge at least 20 minutes but preferably for a couple of hours.

==Notes, tips and variations==
* Savoy cabbage can be used instead of white cabbage
* Other vegetables can be added to the coleslaw for greater variety, including:
** Sliced [[Cookbook:Bell Pepper|bell peppers]] (red, yellow, and orange)
** [[Cookbook:Grater|Grated]] [[Cookbook:Carrot|carrots]]
** Chopped [[Cookbook:Nuts and seeds|nuts]] (e.g. [[Cookbook:Almond|almonds]], [[Cookbook:Walnut|walnuts]])
* Some people prefer to sweeten the dressing by adding up to 2 tablespoons of [[Cookbook:Sugar|sugar]] to the mayonnaise and vinegar
* Spices can be added to the dressing to "liven it up" (e.g. ground [[Cookbook:Pepper|black pepper]], [[Cookbook:Celery|celery seeds]])

[[Category:Inexpensive recipes]]
[[Category:Recipes for salad]]
[[Category:Vegetarian recipes]]
[[Category:Naturally gluten-free recipes]]
[[Category:Recipes using green cabbage]]
[[Category:Recipes using onion]]
[[Category:Recipes_with_metric_units|{{PAGENAME}}]]
[[Category:Recipes using mayonnaise]]
