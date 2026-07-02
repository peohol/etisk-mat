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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Tzatziki").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Tzatziki

## Råinnhold
{{Recipe summary
| Category = Sauce recipes
| Difficulty = 2
| Image = [[File:Tzatziki01.jpg|300px]]
}}

{{recipe}} | [[Cookbook:Cuisine of Greece|Cuisine of Greece]]

'''Tzatziki''' is a yogurt sauce that's great over gyros, pitas, salads, lamb, as a dip, or for anything you'd like a cool tasty sauce on.
== Ingredients ==
* 1½ [[Cookbook:Cup|cups]] [[Cookbook:Yogurt|yogurt]]
* 4 cloves [[Cookbook:Garlic|garlic]], [[Cookbook:Mincing|minced]]
* 1 [[Cookbook:tablespoon|tablespoon]] [[Cookbook:Dill|dill]] (sub. ¼ tablespoon of [[Cookbook:Tarragon|tarragon]] if no dill is available)
* 2 tablespoons [[Cookbook:Olive Oil|olive oil]]
* 4 tablespoons [[Cookbook:Lemon Juice|lemon juice]] (optional)
* 2 small [[Cookbook:Cucumber|cucumbers]], [[Cookbook:Dice|diced]]
* [[Cookbook:Salt|Salt]]
* [[Cookbook:Pepper|White pepper]], to taste (optional)

==Procedure==
# Drain yogurt in a [[Cookbook:Sieve|sieve]] or a [[Cookbook:Cheesecloth|cheesecloth]] for about 3 hours prior to using it. 
# Drain the cucumber and salt it to further remove moisture.
# Combine yogurt, garlic, olive oil, and lemon juice in a bowl and cover and refrigerate for 1 hour or more.
# After refrigerating, add dill and cucumber into bowl and mix with a [[Cookbook:Whisk|whisk]] until smooth.
# Add pepper and salt to taste.

[[Category:Greek recipes]]
[[Category:Recipes for sauces and condiments]]
[[Category:Recipes using yogurt]]
[[Category:Recipes using garlic]]
[[Category:Recipes using cucumber]]
[[Category:Recipes using dill]]
[[Category:Appetizer recipes]]
[[Category:Refrigerated recipes]]
[[Category:Recipes with images]]
[[Category:Recipes using lemon juice]]
