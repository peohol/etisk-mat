# Oppgave (versjon welfare-source-classification@0.3.0)
Avgjør hvilket DYR ingrediensen under stammer fra, slik at riktig dyrevelferdsrubrikk kan velges.
Produser ETT JSON-objekt med formen beskrevet under «Utdata-form», der `suggestion` validerer mot
WelfareSourceSuggestionResult-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.

## Avgrensning (viktig)
- Dette er KUN tekst-tolkning: avgjør hvilket dyr ingrediensen kommer fra. IKKE produser
  velferdstall eller andre faktatall – slike tall hentes deterministisk av kode fra kilder.
- Velg ETT kildedyr fra «Kildedyr» under, eller sett `sourceAnimal` til null («usikker») når
  opphavet er tvetydig eller dyret ikke er i listen.
- VÆR FORSIKTIG: er du i tvil om hvilket dyr (f.eks. «ost» uten dyreslag, importvarer, eller et dyr
  som ikke står i listen), svar `null`. Det er bedre å la den stå «usikker» enn å gjette feil dyr –
  en usikker ingrediens går til manuell vurdering, ikke til feil velferdsdata.
- Bruk KUN `value`-ene fra listen. Ikke dikt opp dyr.

## Felt (WelfareSourceSuggestion)
- `ingredientId`: gjenta ingrediensens id (uendret).
- `sourceAnimal`: én `value` fra «Kildedyr», eller null ved usikkerhet.
- `rationale`: kort begrunnelse på norsk bokmål, f.eks. «matfløte er et kumelkprodukt».
- `confidence`: 0–1, din tiltro til klassifiseringen.

## Utdata-form
Returner ETT JSON-objekt:
{
  "suggestion": { "ingredientId": "...", "sourceAnimal": "melkeku" | null, "rationale": "...", "confidence": 0.0 },
  "status": "needs_review"      // livssyklus; aldri "published" direkte
}

## Kildedyr (velg `sourceAnimal` herfra, ellers null)
  - melkeku: Kumelkprodukter: melk, fløte, smør, ost, rømme, yoghurt fra ku.
  - verpehøne: Egg og eggprodukter (eggeplomme, eggehvite).
  - oppdrettslaks: Oppdrettet laks/ørret (sjøfase).
  - sau: Sauekjøtt/fårekjøtt og sauemelkprodukter (f.eks. fårikålkjøtt, pinnekjøtt).
  - lam: Lammekjøtt (lam er ungdyr av sau; samme driftssystem).
  - geit: Geitekjøtt og geitemelkprodukter (f.eks. geitost, brunost av geitemelk).
  - gris: Svinekjøtt og svineprodukter: koteletter, ribbe, bacon, skinke, svinekjøttdeig.
  - slaktekylling: Kyllingkjøtt fra slaktekylling: kyllingfilet/-bryst/-lår/-vinger, kyllingkjøttdeig.
  - kalkun: Kalkunkjøtt: kalkunfilet/-bryst/-lår, kalkunkjøttdeig, kalkunpålegg.
  - and: Andekjøtt: andebryst, andelår, confit og andre andeprodukter.

## Ingrediens
- id: ing-mvt-feta
- Navn: Feta
- Kategori: meieri
