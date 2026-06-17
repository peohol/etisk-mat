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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Bruschetta").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Bruschetta

## Råinnhold
__NOTOC__
{{recipesummary|category=Italian recipes|servings=depends on loaf size|time=10 minutes|difficulty=1}}

{{recipe}} | [[Cookbook:Cuisine_of_Italy|Cuisine of Italy]] | [[Cookbook:Vegetarian_cuisine|Vegetarian cuisine]]

This article describes general preparation procedures for the popular Italian appetizer (or ''antipasto'') '''Bruschetta''' (plural ''bruschette''), slices of toasted or grilled bread rubbed with garlic, drizzled with olive oil, and seasoned with salt and pepper.<ref name=Field>{{cite book |last=Field |first=Carol |title=Italy in Small Bites |publisher=William Morrow and Company, Inc. |location=New York, New York |date=1993 |page=77 }}</ref> This basic preparation is frequently topped with combinations of flavorful seasonal ingredients. It is a dish coming from the Southern Italian culinary tradition, though variants exist throughout Italy. It is commonly mispronounced in America as "bru-shetta", but should be pronounced with a hard K sound, "bru-sketta."

There are many types of ''bruschetta'', some involving special roasted and/or hard bread which may require a different preparation than the one below. 

The recipe below is a meeting point between Northern and Southern Italy, using an Italian or French baguette-style loaf. You can adapt this recipe to as many servings as you need. As a guideline, you can serve 1 or 2 ''bruschette'' per person.

== Ingredients ==

=== Base ===
* 1 loaf of Italian or French [[Cookbook:Bread|bread]], sliced ½ inch (1.25 cm) thick on the bias
* ½ head [[Cookbook:Garlic|garlic]]
* Kosher salt or sea [[Cookbook:Salt|salt]]
* Freshly-ground black [[Cookbook:Pepper|pepper]]
* Extra-virgin [[Cookbook:Olive oil|olive oil]]
* Toppings of your choice (see examples below)

=== Toppings ===

* Chopped [[Cookbook:Tomato|tomatoes]] with [[Cookbook:Arugula|arugula]] or [[Cookbook:Basil|basil]]
* Cooked white [[Cookbook:Beans|beans]] (topped, if you like, with sautéed kale)
* Sautéed [[Cookbook:Mushroom|mushrooms]] (preferably wild varieties)
* Minced [[Cookbook:Anchovy|anchovies]] flavored with wine [[Cookbook:Vinegar|vinegar]] and herbs
* Thinly-sliced [[Cookbook:Pancetta|pancetta]] crisped under the [[Cookbook:Broiler|broiler]]
* Pugliese-style chopped mixture of summer vegetables (red [[Cookbook:Onion|onion]], [[Cookbook:Cucumber|cucumber]], [[Cookbook:Tomato|tomatoes]], [[Cookbook:Oregano|oregano]], flat-leaf [[Cookbook:Parsley|parsley]], [[Cookbook:Basil|basil]], and [[Cookbook:Red pepper flakes|red pepper flakes]])

==Procedure==
#Toast the bread slices in a toaster oven, under a broiler, or on a grill, until they turn golden.
#Immediately rub the bread with the cut side of the garlic. Sprinkle with salt and black pepper, and drizzle generously with extra-virgin olive oil.
#Serve warm topped with whatever combinations of seasonal ingredients you choose.<ref name=Field></ref>
[[Category:Appetizer recipes|{{PAGENAME}}]] 
[[Category:Recipes using tomato|{{PAGENAME}}]]
[[Category:Italian recipes|{{PAGENAME}}]]
[[Category:Vegetarian recipes|{{PAGENAME}}]]
[[Category:Recipes with metric units|{{PAGENAME}}]]
[[Category:Recipes using bread]]
[[Category:Recipes using garlic]]

[[pl:Książka kucharska/Bruschetta]]

==References==
{{reflist}}
