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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Pancakes_(North_American)").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Pancakes_(North_American)

## Råinnhold
{{recipesummary
| category = Pancake recipes
| Yield = 12–14 pancakes
| servings = 3
| time = 15 minutes
| difficulty = 2
| Image = [[Image:Banana on pancake.jpg|300px|Pancakes]]|
}}
{{recipe}} | [[Cookbook: Flatbread|Flatbread]]

'''North American pancakes''' are a type of [[Cookbook:Pancake|pancake]] prepared from a [[Cookbook: Batter|batter]] that is baked on a hot griddle or frying pan. They exist in several variations in many different local [[Cookbook: Cuisine|cuisines]].

== Ingredients ==
* 120 [[Cookbook: Gram|g]] (½ [[Cookbook: Cup|cup]] or 4 [[Cookbook: Ounce|oz]]) wheat [[Cookbook: Flour|flour]] (white, whole grain or 1:1 mix of white and whole grain)
* 1 ½ [[Cookbook: Teaspoon|tsp]] [[Cookbook: Baking Powder|baking powder]]
* 1 [[Cookbook:Pinch|pinch]] [[Cookbook: Salt|salt]]
* 250 [[Cookbook: Milliliter|ml]] (1 cup or 8 [[Cookbook: Fluid Ounce|fl oz]]) [[Cookbook: Milk|milk]] (substitute [[Cookbook:Buttermilk|buttermilk]] or 1:1 mix of milk and buttermilk)
* 1 [[Cookbook: Eggs|egg]], [[Cookbook: Separate|separated]]
* 1 [[Cookbook: Tablespoon|tbsp]] [[Cookbook: White sugar|white sugar]] (optional; this will add a sweetness to your pancakes and is recommended if you are not using any sauces, syrups or ingredient such as bananas or blueberries that will add natural sugars to the mix)

== Procedure ==
# In a large bowl, mix dry ingredients together until well-blended.
# Add milk and mix well until smooth.
# [[Cookbook: Separate|Separate]] the egg, placing the whites in a medium bowl and the yolks in the batter. Mix batter well.
# [[Cookbook:Whipping|Whip]] whites until stiff and then [[Cookbook: Fold|fold]] into batter gently (skip this step for heavier pancakes or if 1 cup buttermilk is substituted for milk).
# Pour ladles of the mixture into a non-stick [[Cookbook:Frying Pan|pan]], one at a time.
# Cook until the edges are dry and bubbles appear on surface. Flip, then cook until golden.

== Notes, tips, and variations ==
* Serve with [[Cookbook:Butter|butter]], [[Cookbook:Maple Syrup|maple syrup]], fruit, chocolate spread, melted [[Cookbook:Chocolate|chocolate]], [[Cookbook:Jam|jam]], or [[Cookbook:Cheese|cheese]].
* Many variations of this recipe use a whole [[Cookbook: Beaten egg|beaten egg]] instead of the yolk and whipped whites. In these variations, all wet ingredients are mixed together with the dry ingredients to make the batter before moving on to the cooking.
* Use [[Cookbook: Buttermilk|buttermilk]] or yogurt instead of milk, or wholegrain flours instead of white. This will change the consistency of the final product—whole grain flours generally lead to a denser heavier pancake, so try mixing white and wheat in various proportions as suggested above to get the feel you want.
* Try adding sliced fruit such as [[Cookbook: Banana|banana]] and [[Cookbook: Apple|apple]], or broken crispy bacon to the batter after pouring into the skillet and before flipping.

[[Category:Recipes for pancakes|{{PAGENAME}}]]
[[Category: Breakfast recipes|{{PAGENAME}}]]
[[Category: Recipes with metric units|{{PAGENAME}}]]
[[Category: Vegan recipes|{{PAGENAME}}]]
[[Category: Vegetarian recipes|{{PAGENAME}}]]
[[Category:Recipes using baking powder]]
[[Category:Recipes using egg]]

[[fr:Cuisine:Pancake]]
[[he:ספר מתכונים/פנקייק]]
[[it:Libro di cucina/Ricette/Pancake]]
[[nl:Kookboek/Pannenkoeken]]
[[Category:Recipes using white sugar]]
[[Category:Recipes using wheat flour]]
[[Category:Recipes using cow milk]]
