# ADR 0088: Auto-innhenting matcher på det NORSKE ingrediensnavnet (diakritikk-uavhengig)

Status: akseptert
Dato: 2026-06-16

## Kontekst

Det første reelle gjennomløpet av agent-pipelinen på engelske Wikibooks-oppskrifter (ADR 0086/0087)
avdekket at auto-innhentingen `acquire-gaps` (ADR 0076) hentet **0 ingredienser**. Årsaken var en
språk-mismatch:

- `acquire-gaps` renset ingrediensnavnet fra den **engelske kildelinjen** (`parseIngredientName`),
  f.eks. «2 avocados» → «avocados», «2 tbsp red wine vinegar» → «red wine vinegar».
- Matvaretabellen-katalogen (eneste godkjente ernæringskilde) og P&N-/biodiversitets-nøkkelordene er
  **norske**. «avocados»/«red wine vinegar» traff derfor ingenting; bare ord som tilfeldigvis er like
  på engelsk og norsk («salt») kom i nærheten.

Standardiseringen produserer allerede et NORSK navn per ingrediens (sluggen, f.eks. `ing-avokado`,
`ing-rodvinseddik`). Det ble bare aldri brukt til innhentingen. Verifisert mot den live katalogen
(2118 matvarer): de norske navnene treffer trygt der de engelske bommet (avokado→«Avokado, rå»,
rødvinseddik→«Rødvinseddik», jalapeño→«Jalapeño, rå», koriander, hvitløk, …).

En komplikasjon: ingrediens-id-er/slugger er ASCII (`ing-hvitlok`, `ing-rodvinseddik`), så det
slug-utledede navnet mangler ø/å/ñ. Uten diakritikk-folding bommer «hvitlok» på katalogens «Hvitløk»
og på P&N-nøkkelordet `/hvitløk/`.

## Beslutning

1. **Match på det norske navnet, ikke kildelinjen.** `acquire-gaps` utleder søkenavnet fra
   ingrediens-id-en/sluggen (`ing-rodvinseddik` → «rodvinseddik»), med den engelske kildelinjen kun som
   reserve. Dette gjør også innhentingen uavhengig av posisjons-justeringen mot ekstraktet (tidligere
   ga en lengde-mismatch tomme navn, f.eks. når standardiseringen la til en pynt-ingrediens).

2. **Diakritikk-uavhengig navnesammenligning.** Ny delt hjelpefunksjon `foldDiacritics`
   (`@etisk-mat/domain`) folder ø/å/æ/é/ñ/ü/ç til ASCII. Brukt i:
   - **Matvaretabellen-matchingen** (`matchFood.ts`): kun i likhets-/prefiks-/substring-testene;
     «rå»/«norsk»-bonusene beholdes på de ufoldede tokenene.
   - **P&N-produktforslaget** (`pooreNemecek.ts`) og **biodiversitets-forslaget**
     (`biodiversityRubric.ts`): både nøkkelordmønstrene (foldes én gang) og søkenavnet foldes, så
     ASCII-slugger treffer aksentreglene. De dokumenterte hullene (salt/krydder/smør/vann, ADR 0074)
     avvises fortsatt på foldet form.

Resultatet: en ny norsk basisvare (f.eks. avokado, lime, jalapeño) får nå hentet ernæring + masse
(tetthet/standardvekt) fra Matvaretabellen, og miljø/biodiversitet fra P&N/DeDuCE der katalogen/
nøkkelordene/kategorien dekker den – i stedet for å falle gjennom som et tomt `create_new`-utkast.

## Konsekvenser

- Provenans-prinsippet er uendret: vi henter fortsatt KUN strukturerte fakta fra godkjente kilder,
  og usikre/tvetydige treff (margin < 15) går fortsatt til review. Folding endrer bare hvilke navn
  som regnes som «samme», ikke hvilke kilder som brukes.
- Diakritikk-folding er ren sammenligning; brukerrettet visningstekst er fortsatt korrekt bokmål.
- **Gjenstår (eget steg, ADR kommer):** ingrediensene hentes nå, men ingenting STOPPER ennå en
  oppskrift hvis en ingrediens likevel mangler kjernedata (krydder/urter/sammensatte varer som
  «pico de gallo» har f.eks. ingen P&N-kategori). Neste steg er en **fullstendighets-gate** som lar
  en oppskrift gå videre bare når alle ingrediensene er kjerne-komplette, og ellers **parkerer** den
  med en presis mangelrapport (uten admin-review midt i løypa). Da må gaten skille «dimensjon er et
  dokumentert N/A for varen» (salt har ingen miljø) fra «dimensjon mangler».
