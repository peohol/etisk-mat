# Oppgave (versjon recipe-standardization@0.5.0)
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
Hentet fra godkjent kilde (SourceRecord src-etisk-mat-egne-oppskrifter): https://www.etiskmat.no/egne-oppskrifter/lasagne

## Oppskrift (ekstrakt eller råtekst)
{"title":"Lasagne","language":"nb","ingredientLines":["1 pakke vegansk kjøttdeig","1 løk","2 hvitløksfedd","1 gulrot","400 g hermetiske tomater","2 ss tomatpuré","4 ss misopaste","2 dl vann","Masse basilikum","Salt etter behov","½ teskje pepper","Olivenolje til steking","2 ss smør","3 ss hvetemel","6 dl melk","5 ss revet parmesan","1 ts salt","0.5 ts pepper","0.5 ts muskattnøtt","lasagneplater","revet ost"],"ingredientSections":[{"name":"Tomatsaus","lines":["1 pakke vegansk kjøttdeig","1 løk","2 hvitløksfedd","1 gulrot","400 g hermetiske tomater","2 ss tomatpuré","4 ss misopaste","2 dl vann","Masse basilikum","Salt etter behov","½ teskje pepper","Olivenolje til steking"]},{"name":"Hvit saus","lines":["2 ss smør","3 ss hvetemel","6 dl melk","5 ss revet parmesan","1 ts salt","0.5 ts pepper","0.5 ts muskattnøtt"]},{"name":"Avsluttende tilbereding","lines":["lasagneplater","revet ost"]}],"steps":["Sett ovnen på 225 °C.","Hakk løk og hvitløk. Riv gulrot.","Stek “kjøttdeig” for seg selv i litt olivenolje, og overfør til en beholder.","Stek løken i olivenolje. Fortsett å steke til den har fått mye farge, ca. 5 minutter.","Tilsett hvitløken og stek i et minutt til.","Tilsett tomatpuréen og stek i et minutt til.","Tilsett resten. La alt småkoke i 10 minutter, til den begynner å tykne.","Riv parmesanost og muskattnøtt, og mal pepper. Smelt smør og rør inn mel. Ikke la det brunes.","Tilsett en liten mengde melk under omrøring og rør til det blir en jevn paste.","Tilsett ⅓ av den resterende melken og rør til konsistensen blir jevn.","Tilsett resten av melken, og rør til sausen tykner og begynner å boble.","Tilsett ost og krydder.","Start og slutt med et lag hvit saus.","Legg på lasagneplater, rød saus, hvit saus, lasgneplater osv.","Dryss ost oppå det siste laget med hvit saus.","Stek i 25 minutter, midt i ovnen på over- og undervarme.","La kjøle seg ned i 20 minutter før servering."],"servings":4,"sourceUrl":"https://www.etiskmat.no/egne-oppskrifter/lasagne"}
