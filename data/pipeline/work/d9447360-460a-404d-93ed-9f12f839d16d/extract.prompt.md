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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Basic_Vinaigrette").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Basic_Vinaigrette

## Råinnhold
{{recipe}} [[Category:Recipes for salad dressing]]
[[Category:Recipes using vinegar]]
[[Category:Recipes using Dijon mustard]]
{{recipesummary|category=Salad dressing recipes|yield=½ cups ({{convert|125|ml|USoz|abbr=on|disp=s}})|time=5 minutes|difficulty=1}}
{{nutritionsummary|1 tablespoon (15 ml)|8|91|90|10 g|1.1 g|0 mg|50 mg|0.2 g|0 g|0.1 g|0.1 g|0%|0%|0%|0%}}

Traditionally, a 1:3 ratio of acid to fat is used in a vinaigrette. Mustard can keep it from separating.

== Ingredients ==

* 2 [[Cookbook:Tablespoon|tbsp]] red [[Cookbook:Wine vinegar|wine vinegar]]
* 6 tbsp extra-virgin [[Cookbook:Olive Oil|olive oil]]
* 2 [[Cookbook:Teaspoon|tsp]] [[Cookbook:Dijon Mustard|Dijon mustard]]
* [[Cookbook:Salt|Salt]], to taste
* [[Cookbook:Pepper|Pepper]], to taste

== Procedure ==
#[[Cookbook:Whisk|Whisk]] together vinegar and mustard.
#Slowly stream in oil while whisking continuously.
#Taste and check for seasoning; adjust as desired.
#[[Cookbook:Tossing|Toss]] with salad greens and serve.
