# Oppgave (versjon recipe-standardization@0.6.0)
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
Hentet fra godkjent kilde (SourceRecord src-wikibooks-cookbook): https://en.wikibooks.org/wiki/Cookbook:Tabbouleh_I
Feltene "source", "createdAt" og "updatedAt" settes DETERMINISTISK av pipelinen
(kilderegisteret + kandidaten) og overstyres uansett – UTELAT dem i svaret.

## Oppskrift (ekstrakt eller råtekst)
{"title":"Cookbook:Tabbouleh I","language":"en","ingredientLines":["1 cup (240 ml) bulgur wheat (medium grind)","½ cup (120 ml) olive oil","½ cup (120 ml) lemon juice","1 tbsp salt","Ground black pepper","1 bunch parsley (Italian or curly)","½ green bell pepper (optional)","½ red bell pepper (optional)","Sliced ripe olives (optional)","1 dash of ground nutmeg (optional)","2–3 ripe tomatoes (optionally peeled)"],"steps":["Cover the wheat in boiling water and let stand for 5 minutes, then drain.","Stir lemon juice, oil, salt, and pepper into the wheat, and refrigerate while the rest of the vegetables are chopped.","Core and finely chop the bell peppers.","Remove the larger stems from the parsley and finely chop.","Peel the tomatoes, quarter them, discard the seeds, and chop finely.","Mix all the vegetables along with olives and nutmeg into the wheat.","Refrigerate at least 4 hours."],"category":"Salad recipes","sourceUrl":"https://en.wikibooks.org/wiki/Cookbook:Tabbouleh_I"}
