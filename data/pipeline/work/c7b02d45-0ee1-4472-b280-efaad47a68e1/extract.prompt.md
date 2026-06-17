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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Pico_de_Gallo").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Pico_de_Gallo

## Råinnhold
{{Recipe summary
| Category = Mexican recipes
| Difficulty = 1
}}

{{recipe}} | [[Cookbook:Sauces|Sauces]] | [[Cookbook:Cuisine of Mexico|Mexican Cuisine]] | [[Cookbook:Tex-Mex cuisine|Tex-Mex cuisine]]

'''Pico de Gallo''' has two meanings in Mexican cuisine. The most familiar to North Americans is a fresh, tomato-based salad. It is what North Americans usually mean when talking about 'ensalada' or 'tomato ensalada'. This ensalada is never cooked.

The second meaning, more common in some regions of Mexico, is a spice mixture including salt and dried chiles, which is served over fresh fruit, often with lime juice. If one is unfamiliar with the regional origin of a recipe including pico de gallo, context may be the only way to determine which meaning is intended, though for US-Mexican dishes the uncooked salsa meaning will almost always be correct.

== Ingredients ==

*2 [[Cookbook:Cup|cups]] [[Cookbook:Chopping|chopped]] fresh, seeded [[Cookbook:Tomato|tomato]]
*½ cup chopped white or yellow [[Cookbook:Onion|onion]]
*2 [[Cookbook:Tablespoon|tablespoons]] chopped [[Cookbook:Cilantro|cilantro]]
*½ [[Cookbook:Teaspoon|teaspoon]] [[Cookbook:Salt|salt]]
*2 teaspoons freshly squeezed [[Cookbook:Lime|lime]] juice
*1 teaspoon ground [[Cookbook:Pepper|black pepper]]
*1 ½ tablespoons stemmed, seeded, and [[Cookbook:Mince|minced]] [[Cookbook:Jalapeño|jalapeño]] or other [[Cookbook:Chiles|chiles]]
*1 small clove of [[Cookbook:Garlic|garlic]], minced
*[[Cookbook:Hot Sauce|Hot sauce]], to taste

== Procedure ==

#Wash vegetables and cilantro.
#Combine vegetables, mixing well.
#Add salt, pepper, chiles, lime juice, and garlic.
#Add hot sauce as desired.
#Let stand 30 minutes to allow flavors to meld.

[[Category:Mexican recipes]]
[[Category:Tex-Mex recipes]]
[[Category:Recipes for salad]]
[[Category:Recipes using tomato]]
[[Category:Recipes for salsa]]
[[Category:Recipes using chile]]
[[Category:Recipes using cilantro]]
[[Category:Raw recipes]]
[[Category:Recipes using garlic]]
[[Category:Recipes using jalapeño chile]]
[[Category:Recipes using lime juice]]
