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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Basic_Scrambled_Eggs").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Basic_Scrambled_Eggs

## Råinnhold
__NOTOC__{{Recipe summary
| Category = Egg recipes
| Servings = 1
| Difficulty = 2
}}

{{recipe}}

== Ingredients ==
* 3 [[Cookbook:egg|egg]]s
* 2–3 [[Cookbook:Tablespoon|tbsp]] [[Cookbook:Milk|milk]] (optional)
* 2 tbsp [[Cookbook:Butter|butter]]
* ¼ [[Cookbook:Teaspoon|tsp]] [[Cookbook:Salt|salt]] (or to taste)
* ⅛ tsp [[Cookbook:pepper|black pepper]] (or to taste)

== Procedure ==
# Crack eggs into a measuring cup.
# Add the milk (if desired) and salt.
# Using a [[Cookbook:Whisk|whisk]] or fork, [[Cookbook:Beating|beat]] the mixture until foamy.
# Melt butter in a [[Cookbook:Frying Pan|frying pan]] on medium heat
# Pour eggs into frying pan.
# Stir mixture to break up the egg as it cooks and allow more liquid to touch the hot pan. Stirring rapidly will create small curds, while slower stirring will create larger curds.
# Cook until just before you feel that they are done, since the eggs will continue to cook after being removed from the pan. The eggs are done when the sheen disappears; stop cooking just before this happens.
# Transfer to a plate. Season with black pepper (black pepper will burn and become bitter if seasoned before cooking).
# Eat as is or with [[Cookbook:Ketchup|ketchup]] ([[Cookbook:Tomato Sauce|tomato sauce]]), [[Cookbook:Salsa|salsa]], and/or butter on [[Cookbook:Toast|toast]].

== Notes, tips, and variations ==
* For a [[Cookbook:Low-sodium Cooking|low-sodium]] version, omit salt and use unsalted butter.
* Grated [[Cookbook:Cheddar cheese|cheddar cheese]] can be added into the mixture or on top of the cooked eggs.
* Sour cream may be used in place of milk for a creamier and richer version.
* Cook ⅓ cup (25 g / 0.88 oz) of crumbled cooked meats (like [[Cookbook:Bacon|bacon]] or [[Cookbook:Sausage|sausage]]) or chopped vegetables (like [[Cookbook:Mushroom|mushrooms]] or [[Cookbook:Bell Pepper|bell pepper]]) for a couple of minutes before adding the egg mixture. See also [[Cookbook:Southwestern Scramble|Southwestern Scramble]].

[[Category:Breakfast recipes]]
[[Category:Recipes using egg]]
[[Category:Pan fried recipes]]
[[Category:Breakfast recipes]]
[[Category:Vegetarian recipes]]
[[Category:Recipes using butter]]
[[Category:Recipes using cow milk]]
