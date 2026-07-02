# Oppgave (versjon gap-fill-source-selection@0.1.0)
Systemet mangler data for ÉN dimensjon for ingrediensen under, og en admin har lagt igjen et hint.
Velg OPPSLAGSNØKKELEN (`lookupKey`) som den deterministiske innhentingen skal bruke mot den godkjente
kilden for dimensjonen. Produser ETT JSON-objekt der `suggestion` validerer mot
GapFillSuggestionResult-skjemaet i @etisk-mat/domain.

## Regler
- All brukerrettet tekst skal være på norsk bokmål.
- Tillatte visningsenheter er: g, ml, ts, ss, stk. Intern beregning skjer i gram/ml. For stk må kanonisk mengde (g/ml) være sporbar (standardvekt per stykk eller eksplisitt oppgitt).
- Oppgi alltid kilde/provenance. Ikke finn på fakta eller kilder.
- Marker usikkerhet eksplisitt med et confidence-tall mellom 0 og 1.
- Utdata SKAL være gyldig JSON som validerer mot det oppgitte skjemaet.
- Ikke hent data ved fri crawling av tilfeldige nettsider.

## Avgrensning (viktig)
- Dette er KUN tekst-tolkning: tolk admins hint til HVILKEN vare / HVILKET kildedyr som skal slås opp.
  IKKE produser tall (næringsverdier, kg CO₂e, kr/kg, velferds-skår) – slike tall hentes
  deterministisk av kode fra den godkjente kilden.
- Admins kilde-lenke er KUN en pekepinn. Ikke hent data fra den, og ikke crawl den – uansett domene.
- Er du i tvil om hvilken vare/hvilket kildedyr hintet peker på, sett `lookupKey` til null («usikker»).
  Det er bedre å la hullet gå til manuell vurdering enn å slå opp feil vare.

## Felt (GapFillSuggestion)
- `ingredientId`: gjenta ingrediensens id (uendret).
- `dimension`: gjenta dimensjonen (uendret).
- `lookupKey`: oppslagsnøkkelen (se «Dimensjon» under), eller null ved usikkerhet.
- `rationale`: kort begrunnelse på norsk bokmål, f.eks. «admin peker på at varen heter kremfløte».
- `confidence`: 0–1, din tiltro til oppslaget.

## Utdata-form
Returner ETT JSON-objekt:
{
  "suggestion": { "ingredientId": "...", "dimension": "price", "lookupKey": "..." | null, "rationale": "...", "confidence": 0.0 },
  "status": "needs_review"      // livssyklus; aldri "published" direkte
}

## Dimensjon
- price → kilde: Kassalapp (norske butikkpriser)
- lookupKey skal være: det norske varenavnet å søke opp en butikkpris for i Kassalapp (f.eks. «kremfløte»).

## Ingrediens
- id: ing-mvt-bakepulver
- Navn: Bakepulver
- Kategori: tørrvarer_bakevarer
- Admins hint (pekepinn): Kasalapp har mange priser på bakepulver, f.eks. "Bakepulver 250g Freia", "Helios Bakepulver Økologisk 110g", "Bakepulver 225g", "Bakepulver 140 g" m.m. Det er mange kandidater.
- Admins kilde-lenke: https://kassal.app/varer?sok=bakepulver (på et GODKJENT domene – kun en pekepinn, ikke bruk den som faktakilde her)
