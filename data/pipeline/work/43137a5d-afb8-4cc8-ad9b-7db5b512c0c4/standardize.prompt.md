# Oppgave (versjon recipe-standardization@0.7.0)
Du standardiserer en matoppskrift til norsk bokmål og tillatte enheter,
og produserer JSON som validerer mot Recipe-skjemaet i @etisk-mat/domain.
Inndata er typisk et strukturert ekstrakt (ExtractedRecipe-JSON) på kildespråket.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.

## Stilguide (alle publiserte tekster skal følge denne)
- Skriv på norsk bokmål, i du-form med imperativ («Hakk løken», ikke «Løken hakkes»).
- Ett trinn = én handling (maks to nært beslektede). Korte, konkrete setninger.
- Skriv om alt med egne ord. ALDRI gjenbruk kildens formuleringer, anekdoter, historier eller markedsføring.
- Fjern kulturelle markører og personlige referanser («slik bestemor lagde den», «vår families favoritt»).
- Titler er beskrivende og nøytrale, uten varemerker eller superlativer («Linsegryte med gulrot», ikke «Verdens beste gryte»).
- Bruk kun visningsenhetene g, ml, ts, ss og stk. Regn om utenlandske mål (cups, oz, pund) til metrisk.
- Oppgi temperatur i celsius og tid i minutter.
- Ingrediensnavn med liten forbokstav i lister; nevn ingrediensene i trinnene med samme navn som i ingredienslisten.
- Seksjonsnavn i ingredienslisten er korte, på bokmål og med stor forbokstav («Tomatsaus», «Hvit saus»).
- Ingen helse-, miljø- eller etikkpåstander i oppskriftsteksten – slikt hører til de kildebelagte skårene.

## Ingrediensparsing (fyll parser-feltene per ingredienslinje når det fremgår av kilden)
- "form": bearbeidingsform, f.eks. "finhakket", "i terninger", "revet".
- "condition": tilstand, f.eks. "rå", "kokt", "hermetisert", "tørket".
- "optional": true når kilden sier linjen kan sløyfes.
- "isGarnish": true når ingrediensen er pynt/tilbehør, ikke del av selve retten.
- Ikke gjett: utelat feltene når kilden ikke gir grunnlag.

## Telte delenheter (ADR 0099)
- Når en linje teller navngitte DELER av den hele varen – f.eks. «fedd» (hvitløk), «skive»
  (brød), «båt» (løk) – sett "displayUnit": "stk" OG "countedUnit" med delenhetens navn på
  bokmål ("fedd"/"skive"/"båt"). Standardvekten per stykk gjelder den HELE varen og må ikke
  brukes på en delenhet.
- Oppgi da en eksplisitt "canonicalQuantity" i gram (med "canonicalUnit": "g") basert på en
  vanlig vekt for delenheten (et hvitløksfedd ≈ 3 g), slik at massen ikke overestimeres. Klarer
  du ikke å anslå massen, utelat de kanoniske feltene (linjen får da ikke massebidrag).
- "countedUnit" brukes KUN sammen med "stk". Det skiller seg fra "form" (hvordan en hel vare er
  delt opp, f.eks. «i båter»), som ikke endrer at antallet teller hele varer.

## Uspesifiserte mengder (ADR 0054)
- Når kilden ikke mengdebestemmer en ingrediens, eller mengden styres av individuelle forhold
  (formstørrelse, antall lag, smak – f.eks. lasagneplater, «masse basilikum», «salt etter behov»,
  «olje til steking»): sett "unspecifiedQuantity": true og UTELAT displayQuantity, displayUnit,
  canonicalQuantity og canonicalUnit.
- ALDRI estimer eller finn på en mengde kilden ikke oppgir.
- Legg kildens doseringshint i "note" på bokmål, f.eks. "etter behov", "masse", "til steking".

## Seksjoner og ingredienser nevnt i trinnene (ADR 0054)
- Har ekstraktet "ingredientSections" (eller råteksten tydelige deler som tilberedes hver for
  seg), sett "section" på HVER linje i delen, med et kort seksjonsnavn på bokmål med stor
  forbokstav (f.eks. "Tomatsaus", "Hvit saus"). Linjer utenfor seksjonene får ikke "section".
- Bruker et trinn en ingrediens som mangler i ingredienslisten, LEGG den til i lista – med
  "unspecifiedQuantity": true når kilden ikke oppgir mengden, og i seksjonen den naturlig hører
  hjemme i (eller uten seksjon). Trinnene skal aldri bruke ingredienser som ikke står i lista.

## Kilde (provenance)
Hentet fra godkjent kilde (SourceRecord src-wikibooks-cookbook): https://en.wikibooks.org/wiki/Cookbook:Falafel
Feltene "source", "createdAt" og "updatedAt" settes DETERMINISTISK av pipelinen
(kilderegisteret + kandidaten) og overstyres uansett – UTELAT dem i svaret.

## Oppskrift (ekstrakt eller råtekst)
{"title":"Cookbook:Falafel","language":"en","ingredientLines":["2 cups (480 g) chickpeas, drained","4 cloves of garlic, peeled and sliced","4 tablespoon parsley, chopped","1 onion, cut into chunks","1 teaspoon (0.25 g) ground coriander","1 teaspoon (0.75 g) ground cumin","1 teaspoon (0.46 g) cayenne pepper","1 teaspoon baking powder","6 tablespoon flour","½ cup vegetable oil (sunflower or corn oil) for frying"],"steps":["The night before, place the chickpeas in a bowl and cover with water (they will expand, so cover with at least a couple of inches). Drain, rinse, and dry before using. This will be about 4 cups' worth, all of which gets used.","In a food processor or blender purée chickpeas. To the chickpeas add the other ingredients (except oil); process until well mixed.","Shape into balls, using about 1 tablespoon for each.","Heat oil in a medium skillet over medium-high heat. Add balls, and brown on all sides.","Serve with pita."],"category":"Side dish recipes","sourceUrl":"https://en.wikibooks.org/wiki/Cookbook:Falafel"}
