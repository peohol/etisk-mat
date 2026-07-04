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
  "suggestion": { "ingredientId": "...", "dimension": "environment", "lookupKey": "..." | null, "rationale": "...", "confidence": 0.0 },
  "status": "needs_review"      // livssyklus; aldri "published" direkte
}

## Dimensjon
- environment → kilde: Poore & Nemecek (miljø-LCA)
- lookupKey skal være: det norske råvare-/produktnavnet miljø-innhentingen skal matche mot P&N-kategoriene (f.eks. «tomat»).

## Ingrediens
- id: e13bf2bf-0389-59dd-9087-9a8fa7669b6f
- Navn: e13bf2bf 0389 59dd 9087 9a8fa7669b6f
- Admins hint (pekepinn): Se om du finner miljødata på mungbønner i primærkilden.

Se deretter om du finner tallene her:
https://www.nature.com/articles/s41597-025-05016-6

https://www.sciencedirect.com/science/article/pii/S2772427125000385

https://www.sciencedirect.com/science/article/pii/S1470160X23015844
- Admins kilde-lenke: https://www.nature.com/articles/s41597-025-05016-6 (IKKE på et godkjent domene – KUN en pekepinn, aldri en kilde; crawl den ikke)
