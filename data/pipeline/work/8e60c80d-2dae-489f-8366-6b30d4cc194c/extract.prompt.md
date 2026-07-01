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
  "sourceUrl" (nøyaktig "https://en.wikibooks.org/wiki/Cookbook:Hummus").

## Kilde-URL
https://en.wikibooks.org/wiki/Cookbook:Hummus

## Råinnhold
__NOTOC__
{{Ingredient summary
| Image = [[File:Heidi's Red Lentil Hummus (23257726531).jpg|300px]]
| Category = Condiments
}}

{{ingredient}}

'''Hummus''', also '''hoummus''', '''hommus''', '''hommous''', etc, as used in English, is a Levantine blend of sesame seed paste and chickpeas.<ref name=":0">{{Cite web |title=The Science of Great Hummus According to the Food Lab |url=https://www.seriouseats.com/israeli-style-extra-smooth-hummus-recipe |access-date=2024-11-21 |website=Serious Eats |language=en}}</ref> It may also be extended to cover similar products made using other pulses.

== Characteristics ==
While hummus technically takes many forms, the term in English generally refers to "hummus b’tahini".<ref name=":1">{{Cite web |title=A Guide to the Wide World of Hummus |url=https://www.seriouseats.com/a-guide-to-hummus-8641748 |access-date=2024-11-21 |website=Serious Eats |language=en}}</ref> In this form, [[Cookbook:Chickpea|chickpeas]] are puréed with tahini until smooth<ref name=":1" />, and the mixture is usually flavored with lemon and garlic.<ref>{{Cite book |last=McGee |first=Harold |url=https://www.google.com/books/edition/On_Food_and_Cooking/bKVCtH4AjwgC?hl=en&gbpv=0 |title=On Food and Cooking: The Science and Lore of the Kitchen |date=2007-03-20 |publisher=Simon and Schuster |isbn=978-1-4165-5637-4 |language=en}}</ref><ref name=":2">{{Cite book |last=Kipfer |first=Barbara Ann |url=https://books.google.com/books?id=7xUafQwz2tkC&newbks=0&hl=en&source=newbks_fb |title=The Culinarian: A Kitchen Desk Reference |date=2012-04-11 |publisher=Houghton Mifflin Harcourt |isbn=978-0-544-18603-3 |language=en}}</ref>

== Selection and storage ==
Depending on your location, hummus may be sold commercially. Whether purchased or homemade, it should be stored in the fridge to prevent spoilage.

== Techniques ==
If trying to make very smooth hummus, the following steps may be taken:

* Use a high-powered blender instead of a food processor;<ref name=":0" />
* Blend the chickpeas while hot, as they get more viscous and difficult to work with once cooled;<ref name=":0" />
* Peel off or otherwise remove and discard the chickpea skins.<ref>{{Cite web |title= |url=https://www.washingtonpost.com/lifestyle/food/what-people-get-wrong-about-making-hummus/2015/09/04/72c7c844-4dc5-11e5-902f-39e9219e574b_story.html}}</ref>

Hummus made with canned chickpeas can taste metallic, but rinsing well and simmering for additional time can temper this flavor.<ref name=":0" /> Processing the garlic with the lemon juice allows for garlic flavor while reducing its pungency.<ref name=":0" />

== Use ==
Hummus may be used either as a dip or a spread.<ref name=":2" />

== Recipes ==
=== For hummus ===
<categorytree mode="all">Recipes for hummus</categorytree>

=== Using hummus ===
<categorytree mode="all">Recipes using hummus</categorytree>

== References ==
[[pl:Książka kucharska/Hummus]]
[[sv:Hummus]]

[[Category:Condiments]]
