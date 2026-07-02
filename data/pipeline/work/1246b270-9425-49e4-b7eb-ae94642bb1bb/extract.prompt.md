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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Vegetable_Soup").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Vegetable_Soup

## Råinnhold
{{recipesummary|category=Soup recipes|servings=6–8|time=10–15 minutes|difficulty=1}}

{{recipe}} | [[Cookbook:Soups|Soups]]

'''Vegetable soup''' is a [[Cookbook:soup|soup]] made from [[Cookbook:vegetable|vegetable]]s. Many different recipes and variations are possible.

{{1881}}

==Ingredients==
* 1 [[Cookbook:onion|onion]]
* 1 [[Cookbook:turnip|turnip]]
* 1 [[Cookbook:potato|potato]]es, pared
* 1 [[Cookbook:carrot|carrot]]
* 1 head of [[Cookbook:celery|celery]]
* 3 [[Cookbook:pint|pint]]s water
* 1 slice of [[Cookbook:bread|bread]], toasted and buttered

==Procedure==
#Boil the onion, turnip, potatoes, carrot, and celery in the water until the vegetables are cooked.
#Insert the bread into a bowl. Pour the soup over it.

==Notes, tips, and variations==
* [[Cookbook:Tomato|Tomatoes]] also make a welcome addition to the soup. 

[[Category:Soup recipes]]

[[sr:Кувар:Чорба од поврћа]]
[[Category:Recipes using onion]]
[[Category:Recipes using turnip]]
[[Category:Recipes using potato]]
[[Category:Recipes using carrot]]
[[Category:Recipes using celery]]
[[Category:Recipes using bread]]
[[Category:Recipes using butter]]
