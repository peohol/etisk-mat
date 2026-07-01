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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Oat_Porridge").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Oat_Porridge

## Råinnhold
{{recipesummary|category=Breakfast recipes|servings=1|time=15 minutes|difficulty=2|image=[[Image:Oatmealraisins2.jpg|300px|Oatmeal with raisins]]}}
__NOTOC__
{{recipe}} | [[Cookbook:Vegetarian cuisine|Vegetarian]] | [[Cookbook:Breakfast|Breakfast]]

'''Porridge''' (also known in American English as '''hot cereal'''), is a simple dish made by boiling [[Cookbook:Grain|grain]] (often [[Cookbook:Rolled Oats|rolled oats]]) in water or milk. Porridge made from Irish oats, also called steel-cut oats, takes longer to cook—typically 15–20 minutes.

==Ingredients==
* ½ [[Cookbook:Cup|cup]] (45 [[Cookbook:gram|g]]) rolled [[Cookbook:Oats|oats]] or other grain
* ¾ cup (180 [[Cookbook:Milliliter|ml]]) water
* ¾ cup (180 ml) [[Cookbook:Milk|milk]]

==Procedure==
#Mix oats and water, then bring to the [[Cookbook:Boiling|boil]], covered with a lid.
#Once bubbling, stir and reduce temperature to the lowest possible to maintain [[Cookbook:Simmering|simmering]]. Replace lid and watch carefully to prevent boiling over.
#Stir every minute or so. After five minutes, remove lid, stir thoroughly and add milk.
#Mix through, and keep stirring until fully mixed.
#Serve and add [[cookbook:raisin|raisins]], [[Cookbook:Sugar|sugar]], [[Cookbook:Brown Sugar|brown sugar]], [[Cookbook:Maple Syrup|maple syrup]], a pinch of [[Cookbook:Salt|salt]], [[Cookbook:Honey|honey]] or inverted sugar syrup to taste.

==Notes, tips, and variations==

* Soak whole grains over night and change water. Soaking softens the grains and reduces cooking time, although whole oats still require 45–60 minutes simmering. Rinsing also reduces starch and pesticide residue. Steel cut oats should simmer for 20–30 minutes, or to the desired texture. Let the water boil out for a chewier, rice-like flavor with whole oats or leave some water in as is common with rolled oats and instant oats.
* Porridge can be made using water, milk, or a mixing of the two depending on taste. Other ingredients may include [[Cookbook:Butter|butter]], [[Cookbook:Date|dates]], [[Cookbook:Banana|bananas]], [[Cookbook:Apple|apples]], and [[Cookbook:Cinnamon|cinnamon]]. Add apples and cinnamon during the cooking process to infuse the flavor. If you want to avoid milk products, it is also possible to use [[Cookbook:Soy Milk|soy milk]] instead of cow's milk. Corn oil also works well with honey and figs, out of the vegetable oils. Honey itself combines well with apples and cinnamon while raisins, dates, and bananas are popular with dairy ingredients. Winter squash can be added to finer grains like wheat and millet.
* 3 tbsp (90 ml) of milk powder or non-dairy milk powder can replace liquid milk by increasing water to 1½ cups (360 ml)
* Porridge was traditionally cooked over a wooden fire and in a cast iron pot which prevents burning and doesn't interfere with the flavor. In modern times, any pot will do as long as it is thick enough to distribute the heat. 
* Instant oats are the easiest and fastest to cook as they only need boiling water and as this may be also done with a microwave oven.

[[Category:Breakfast recipes]]
[[Category:Vegetarian recipes]]
[[Category:Recipes using oat]]
[[Category:Boiled recipes]]
[[Category:Recipes with metric units]]
[[Category:Kid-friendly recipes]]
