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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Banana_Bread_I").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Banana_Bread_I

## Råinnhold
__NOTOC__
{{recipesummary
| Category = Bread recipes
| Servings = 
| Time = 1 hour
| Rating = 2
| Energy = 
| Image = 
}}{{recipe}} | [[Cookbook:Bread|Bread]]

This is a basic, reliable '''banana bread''' recipe. The perfect thing to do with over-ripe bananas! An alternative version of this recipe can be found [[Cookbook:Banana bread II|here]].

== Ingredients ==
{| class="wikitable" style="background: none"
!Ingredient
!Count
!Volume
<ref group="note">Weight conversions from USDA National Nutrient Database. Original recipe text and ingredient order preserved. Banana size range is extra small to extra large. Large egg size presumed.</ref>
!Weight
![[Cookbook:Baker's Percentage|Baker's %]] (optional)
|-
|[[Cookbook:Sugar|White sugar]]
|
|1 [[Cookbook:Cup|cup]]
|200 [[Cookbook:Gram|g]]
|80%
|-
|[[Cookbook:Butter|Butter]], softened
|
|½ cup
|113 g
|45.4%
|-
|[[Cookbook:Banana|Bananas]] (the riper the better), mashed
|3 [[Cookbook:Each|ea]].
|
|243–456 g
|97.2-182.4%
|-
|[[Cookbook:Egg|Eggs]]
|2 ea.
|
|100 g
|40%
|-
|All-purpose [[Cookbook:Flour|flour]]
|
|2 cups
|250 g
|100%
|-
|[[Cookbook:Baking Soda|Baking soda]]
|
|½ [[Cookbook:Teaspoon|tsp]]
|2.3 g
|0.92%
|-
|Sour milk or [[Cookbook:Buttermilk|buttermilk]]
|
|⅓ cup 
|81 g
|32.67%
|-
|[[Cookbook:Salt|Salt]]
|
|¼ tsp
|1.5 g
|0.6%
|-
|[[Cookbook:Vanilla|Vanilla extract]]
|
|1 tsp
|4.2 g
|1.68%
|-
|'''Total'''
|
|
|'''996–1209 g'''
|'''398.47-483.67%''' 
|}

== Procedure ==
# Preheat [[Cookbook:Oven|oven]] to [[Cookbook:Oven Temperatures|350°F (175°C)]]. 
# Lightly grease an 8 x 4-[[Cookbook:Inch|inch]] (20 x 10 [[Cookbook:Centimetre (cm)|cm]]) [[cookbook:loaf pan|loaf pan]].
# Combine all ingredients into a large [[cookbook:mixing bowl|mixing bowl]]. Beat well.
# Pour batter into pan.
# [[cookbook:Bake|Bake]] on middle shelf of oven for 60 minutes, or until a [[Cookbook:Toothpick|toothpick]] inserted into the center of the loaf comes out clean.  

== Notes, tips, and variations ==

* ½ tsp [[Cookbook:Baking Powder|baking powder]] and ⅓ cup milk can be substituted for the sour milk/buttermilk and baking soda.
* ½ cup nuts may also be added to the mixture

==Conversion notes==
{{reflist|group=note}}



[[Category:Recipes for banana bread|Banana bread]]
[[Category:Breakfast recipes|Banana bread]]
[[Category:Recipes for dessert]]
[[Category:Recipes using banana]]
[[Category:Baking recipes]]
[[Category:Vegetarian recipes]]
[[Category:Recipes with metric units]]
[[Category:Recipes using butter]]
[[Category:Recipes using baking soda]]
[[Category:Recipes using buttermilk]]
[[Category:Recipes using egg]]
[[Category:Recipes using all-purpose flour]]

[[hy:Եփութուխ:Ադամաթուզե հաց]]
[[Category:Recipes using white sugar]]
