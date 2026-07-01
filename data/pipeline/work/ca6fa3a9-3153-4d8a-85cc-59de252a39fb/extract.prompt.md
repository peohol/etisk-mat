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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Red_Lentil_Soup").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Red_Lentil_Soup

## Råinnhold
{{Recipe summary
| Category = Soup recipes
| Servings = 4
| Image = [[File:Lentil soup in a bowl.jpg|300px]]
}}

{{recipe}}| [[Cookbook:Vegan cuisine|Vegan Cuisine]] | [[Cookbook:Soups|Soups]]

== Ingredients ==
* 1–2 [[Cookbook:Tablespoon|tablespoons]] [[Cookbook:Olive Oil|olive oil]]
* 1 [[Cookbook:Onion|onion]], [[Cookbook:Dice|diced]]
* 2 [[Cookbook:Carrot|carrots]], [[Cookbook:Dice|diced]]
* 2 cloves [[Cookbook:Garlic|garlic]], [[Cookbook:Mince|minced]]
* ½ [[Cookbook:Pound|lb]] dry red [[Cookbook:Lentil|lentils]]
* 6 [[Cookbook:Cup|cups]] water or [[Cookbook:Stock|stock]]
* 1 [[Cookbook:Bay Leaf|bay leaf]]

== Procedure ==
#[[File:Lentil soup done.jpg|thumb|Finished lentil soup, with potatoes, parsley, and dill added|308x308px]]Pick over the lentils to remove any debris if needed. Rinse well.
#Heat the olive oil in a large pan over medium heat. Once oil is hot, add the onion and carrots. [[Cookbook:Sautéing|Sauté]] for a few minutes, until the vegetables have started to soften, then add the garlic.
#Add the lentils, bay leaf, and water to the pot. [[Cookbook:Simmering|Simmer]] over low-medium heat for 20–30 minutes until lentils are softened. 
#Serve hot.

== Notes, tips, and variations ==

* Herbs and/or spices can be added to the sautéing vegetables, such as [[Cookbook:Cumin|cumin]], [[Cookbook:Thyme|thyme]], [[Cookbook:Oregano|oregano]], and/or [[Cookbook:Red Pepper|red pepper]] flakes.  
* [[Cookbook:Hot Sauce|Hot sauce]] can be added to taste. Freshly-squeezed [[Cookbook:Lemon Juice|lemon juice]] is a nice addition, preferably immediately before serving.

[[Category:Vegan recipes]]
[[Category:Recipes for soup]]
[[Category:Recipes using red lentil]]
[[Category:Boiled recipes]]
[[Category:Recipes using bay leaf]]
[[Category:Recipes using carrot]]
[[Category:Recipes using garlic]]
[[Category:Recipes using broth and stock]]
