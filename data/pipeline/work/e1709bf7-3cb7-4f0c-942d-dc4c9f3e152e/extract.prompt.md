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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Cheese_Omelette").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Cheese_Omelette

## Råinnhold
{{Recipe summary
| Category = Egg recipes
| Difficulty = 2
}}

{{recipe}}

== Ingredients ==
* 2 [[Cookbook:Egg|eggs]], room temperature and beaten
* 1 [[Cookbook:Pinch|pinch]] of fine-grain [[Cookbook:Salt|salt]]
* 1 [[Cookbook:Cup|cup]] [[Cookbook:Grating|grated]] [[Cookbook:Monterey Jack Cheese|Monterey Jack]] cheese, room temperature
* ½ cup grated [[Cookbook:Mozzarella Cheese|mozzarella cheese]], room temperature 
* ¼ cup grated mild [[Cookbook:Cheddar Cheese|Cheddar cheese]], room temperature
* 2 ½ slices [[Cookbook:Pepper Jack|pepper jack cheese]], [[Cookbook:Dice|diced]] extremely fine and at room temperature
* [[Cookbook:Butter|Butter]]

== Procedure ==
#Heat a small nonstick [[Cookbook:Skillet|skillet]] over medium high heat until butter bubbles nicely when you swirl it around.
#If you did not swirl the butter around the pan already, do so now. Add eggs and salt to pan and cook until nicely browned on side facing pan.
#Sprinkle cheeses over half the uncooked side of eggs. Fold the eggs in half, then cook just until cheese has been melted and heated through. Serve.

[[Category:Recipes using egg]]
[[Category:Recipes using cheddar]]
[[Category:Recipes for omelettes]]
[[Category:Breakfast recipes]]
[[Category:Pan fried recipes]]
[[Category:Recipes using butter]]
[[Category:Recipes using monterey jack]]
[[Category:Recipes using low-moisture mozzarella]]
