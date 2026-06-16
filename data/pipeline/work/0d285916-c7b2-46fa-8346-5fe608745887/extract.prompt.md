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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Pancake").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Pancake

## Råinnhold
{{Cookdp}}

'''Pancakes''' are a subcategory of [[Cookbook:Flatbread|flatbreads]] made by cooking a [[Cookbook:Batter|batter]] on a hot pan or [[Cookbook:Griddle|griddle]].

== Characteristics ==
Pancakes vary widely in size, shape, and ingredients. Their main shared trait is that they are typically made from a relatively thin batter and cooked on a pan or griddle. A select few are made from a very thin dough instead of a batter, and a few exceptions are [[Cookbook:Baking|baked]] in the [[Cookbook:Oven|oven]].

Most pancakes are either filled or topped with other ingredients, both sweet and savory. Depending on the variety and the culture, they can be eaten at all meals.

== Varieties ==

* '''[[Cookbook:Pancakes (North American)|American pancakes]]:''' wheat-based and chemically leavened; fluffy, usually served with sweet toppings as [[Cookbook:Breakfast|breakfast]] or [[Cookbook:Brunch|brunch]]
* '''[[Cookbook:Crêpe|Crêpes]]:''' large, thin pancakes; typically with sweet or savory fillings
* '''[[Cookbook:Bliny|Blini]]:''' small, round, and puffed; often topped with [[Cookbook:Sour Cream|sour cream]], smoked fish, and/or [[Cookbook:Caviar|caviar]]
* '''Blintz:''' thin pancakes enclosing a filling of sweetened [[Cookbook:Cheese|cheese]] or [[Cookbook:Jam|jam]]
* '''Palacsinta:''' very thin Hungarian pancake
* '''Dutch pancakes:''' puffy, eggy pancakes baked in the oven; similar to Yorkshire pudding
* '''Bao bing:''' plain Chinese pancake made of wheat flour
* '''Chinese scallion pancakes (''cong you bin''):''' layered savory pancake filled with scallions
* '''Jeon:''' variety of Korean pancake; often filled with savory ingredients
* '''Dadar gutung:''' Indonesian pancake with sweet fillings
* '''Matefaim:''' thick French pancake
* '''Injera:''' fermented [[Cookbook:Teff|teff]]-based Ethiopian pancake; used to scoop up and eat other foods
* '''Farinata:''' savory, [[Cookbook:Chickpea|chickpea]]-based Italian pancake
* '''[[Cookbook:Dosa II|Dosa]]:''' thin South Asian pancake made of fermented [[Cookbook:Rice|rice]]/[[Cookbook:Lentil|lentils]]
* '''Hotteok:''' thick yeasted Korean pancake with sweet fillings
* '''Okonomiyaki:''' Japanese pancakes made from [[Cookbook:Nagaimo|nagaimo]] and filled/topped with a wide range of savory foods
* '''Banh xeo:''' Vietnamese pancake based on rice flour and [[Cookbook:Turmeric|turmeric]]
* Tortilla
* Chremslach
* Arepa
* Schmarren
* Ratzelach
* Swedish pancakes

== Gallery ==
<gallery mode="packed">
File:Injera 1.jpg|Injera
File:Pancake with chocolate topping.jpg|Stacked American pancakes with chocolate sauce
File:Crepes dsc07085.jpg|Crêpes
File:Korean pancake-Pajeon-06.jpg|Korean scallion pancake (''pajeon'')
File:Okonomiyaki with tomato and cheeze (4716607523).jpg|Okonomiyaki
File:German pancake in Portland.jpg|Dutch pancake
File:Spring onion pancake 2013.JPG|Chinese scallion pancakes (''cong you bing'')
File:Cheese blintzes with blackberries.jpg|Blintzes with blackberries
File:Blini at restaurant Frans & Amélie.jpg|Blini
File:Banh Xeo with fish sauce and vegetables.jpg|Banh xeo
</gallery>

== Recipes ==
{{div col|3}}
<categorytree mode="all">Pancake recipes</categorytree>
{{div col end}}

== External links and references ==

* Davidson, A., Jaine, T. (2014). The Oxford Companion to Food. United Kingdom: OUP Oxford.
* https://www.delightedcooking.com/what-are-pancakes.htm
* https://www.seriouseats.com/pancakes-around-the-world
* https://www.scientificamerican.com/article/bring-science-home-gluten-pancakes/
