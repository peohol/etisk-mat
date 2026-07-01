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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Fried_Rice").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Fried_Rice

## Råinnhold
__NOTOC__
{{recipesummary|category=Rice recipes|servings=4 persons|time=20 minutes|difficulty=2|Image=[[Image:Fried rice by Adonis Chen in Keelung, Taiwan.jpg|300px]]}}
{{recipe}} | [[Cookbook:Rice Recipes|Rice Recipes]]

'''Fried rice''' is a simple dish that is easily modified and can be prepared in as little as five minutes. You may choose which ingredients to use and how much to use. Ingredients can be substituted and leftovers work great! 
==Ingredients==
* Cooked [[Cookbook:Rice|rice]] (leftover rice that has been left refrigerated works well)
* [[Cookbook:Soy Sauce|Soy sauce]]
* [[Cookbook:Oil|Oil]]
* [[Cookbook:Peas|Peas]]
* [[Cookbook:Bean Sprout|Bean sprouts]]
* [[Cookbook:Bok Choy|Bok choy]]
* [[Cookbook:Kidney Bean|Kidney beans]]
* [[Cookbook:Mushroom|Mushroom]]
* [[Cookbook:Carrot|Carrot]]
* [[Cookbook:Sweetcorn|Sweet corn]]
* Fried [[Cookbook:Tofu|tofu]]
* [[Cookbook:Egg|Egg]]
* Aromatics (e.g. [[Cookbook:Onion|onion]], [[Cookbook:shallot|shallot]], [[Cookbook:scallion|scallion]], [[Cookbook:garlic|garlic]])

===Spices===
* [[Cookbook:Black Pepper|Black pepper]]
* [[Cookbook:Sugar|Sugar]]
* [[Cookbook:Salt|Salt]]
*[[Cookbook:chilli pepper|Chilli pepper]]
*Fried rice spice
===Meat (optional)===
Optionally, cooked meat can be included. Leftovers work here too. 
* [[Cookbook:Chicken|Chicken]]
* Char siu (Chinese barbecue [[Cookbook:Pork|pork]])
* Marinated [[Cookbook:Beef|beef]]
* [[Cookbook:Pork|Pork]]
* [[Cookbook:Seafood|Seafood]] (add [[Cookbook:Curry Powder|curry powder]] for curry flavor)
* [[Cookbook:Prawn|Prawns]]
*[[Cookbook:shrimp|Shrimps]]

==Procedure==
===Prepare ingredients===
#If using tofu, cook it.
#If using onions, dice them into whatever size you prefer. 
#If using bok choy, separate the stalk part from the leaf part. Slice the leaf part crosswise into ¾-inch-thick strips, then tear the strips into 2-inch pieces. These pieces will be treated much like the bean sprouts, though perhaps with slightly more cooking. The stalk part will be treated as celery.
#If using bean sprouts, wash them and discard any that are not white and crunchy.
#If using meat, slice into desired sized pieces and cook.

===Cooking===
#Add a generous amount of oil to a large [[Cookbook:Frying Pan|frying pan]] (more than you think you'd need) to avoid sticking. If using a type of sausage or other excessively fatty meat, not as much oil may be needed because of the amount of fat. 
#Add the rice. Cook over the stove on medium-high heat.
#Add the soy sauce, meat(s), eggs, and all vegetables except the onions and bean sprouts.
#Add pepper, a pinch or two of sugar, and optionally some added salt. 
#Add the tofu, bean sprouts, and onion when the rice is almost done (depending on how fried you want them), being careful not to overcook them.

[[Category:Vegan recipes]]
[[Category:Vegetarian recipes]]
[[Category:Recipes using rice]]
[[Category:East Asian recipes]]
[[Category:Recipes using chicken]]
[[Category:Recipes using bean sprout]]
[[Category:Recipes using beef]]
[[Category:Recipes using bok choy]]
[[Category:Recipes using carrot]]
