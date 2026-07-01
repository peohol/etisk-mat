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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Caprese_Salad").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Caprese_Salad

## Råinnhold
{{Recipe summary
| Category = Salad recipes
| Servings = 1–2
| Difficulty = 1
}}

{{recipe}}

'''Caprese salad''' is a delicious Italian dish made with [[Cookbook:Tomato|tomato]] and [[Cookbook:Mozzarella Cheese|mozzarella]] cheese. It is quite simple but tastes great and looks attractive.

== Ingredients ==
* 1 medium [[Cookbook:Tomato|tomato]]
* A few [[Cookbook:Basil|basil]] leaves
* about ¾ the weight of [[Cookbook:Mozzarella Cheese|Mozzarella cheese]] as the tomato, [[Cookbook:Slicing|sliced]]
* [[Cookbook:Olive Oil|Olive oil]]
* [[Cookbook:Vinegar|Balsamic vinegar]]
* [[Cookbook:Italian Seasoning|Italian seasoning]] or [[Cookbook:Oregano|oregano]] and [[Cookbook:Pepper|pepper]] (optional)

== Procedure ==

# Cut the tomato into about 5 slices. 
# Put a slice of mozzarella cheese on top of each tomato slice.
# Cut a horizontal slit halfway through each slice.
# Put a basil leaf on top of each one.
# Sprinkle herbs over each slice.
# Drizzle some vinegar and olive oil on top. Do not mix the vinegar and olive oil.
# Eat fresh. 

[[Category:Italian recipes]]
[[Category:Recipes using tomato]]
[[Category:Recipes using fresh mozzarella]]
[[Category:Recipes using basil]]
