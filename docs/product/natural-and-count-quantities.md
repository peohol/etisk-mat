# Produktnotat: Naturlige enheter og telte/ikke-omregnelige mengder

- Status: Delvis implementert – kjernemekanismen (valgfri kanonisk masse for `stk`) er innført i
  ADR 0029. «Fri mengde»-delen av punkt 3 er dekket av ADR 0054 (`unspecifiedQuantity` for mengder
  som styres av individuelle forhold); sammensatte/kvalifiserte mengder er fortsatt ikke implementert.
- Foreslått av: repo-eier (2026-06-09)
- Relatert: ADR 0006 (`stk` som visningsenhet), ADR 0007 (AttributeProvenance),
  **ADR 0029 (valgfri kanonisk masse for `stk`)**, ADR 0054 (uspesifiserte mengder + seksjoner),
  `docs/product/guided-cooking-mode.md`

## Problemet

Mange oppskrifter oppgir ingredienser i stykk, ikke vekt/volum: «3 egg», «2 bananer»,
«frø fra 3 kardemommekapsler». Å tvinge dette om til gram/ml er:

- **unaturlig for brukeren** – det er upraktisk å veie 3 egg eller måle opp «frø fra 3 kapsler»;
  langt enklere å bare tilsette tingen i sin eksisterende form, og
- **noen ganger praktisk umulig** – «frø fra 3 kardemommekapsler» har ingen meningsfull standardvekt.

## Hva som allerede finnes (ADR 0006)

`stk` er allerede en tillatt visningsenhet. Omregning til kanonisk masse skjer **sporbart** via
ingrediensens `gramPerPiece` eller en eksplisitt `canonicalQuantity` på oppskriftslinjen – ellers
kaster `displayToCanonical`. I dag **krever** `RecipeIngredient` likevel at en kanonisk mengde (g/ml)
oppgis for `stk`-linjer.

## Det som gjenstår / bør vurderes

1. **Behold `stk` i visningen – ikke konverter for brukeren.** I oppskriftsvisning og i veiledet modus
   skal «3 egg» vises som «3 egg», ikke «180 g egg». Kanonisk masse er et **internt** beregningsgrunnlag
   (skåring/aggregering), ikke noe brukeren skal forholde seg til når råvaren telles.
2. **Tillat telte ingredienser uten kjent kanonisk masse.** For ingredienser uten meningsfull
   standardvekt bør en `stk`-linje kunne eksistere med **ukjent/utelatt** kanonisk masse. Skåringslaget
   håndterer allerede manglende masse grasiøst (delsummer + tydelige caveats via `resolveRecipeMassLines`),
   så konsekvensen er «ingen masse-bidrag fra denne linjen», ikke en feil. Dette er en **domeneendring**
   (gjøre `canonicalQuantity` valgfri for `stk`) og krever derfor en egen ADR ved implementering, samt en
   gjennomgang av alt som i dag antar at masse alltid finnes.
3. **Sammensatte/kvalifiserte mengder.** «Frø fra 3 kardemommekapsler» er egentlig «3 kapsler» pluss en
   tilberedning («bruk frøene»). Vurder å uttrykke dette som `displayQuantity: 3`, `displayUnit: "stk"`,
   ingrediens = «kardemommekapsel», og `note: "bruk frøene"` – framfor å presse det inn i en vektenhet.
   Alternativt en egen «fri mengde»-representasjon for tilfeller som ikke passer noen enhet.
4. **Standardvekter med kilde.** Der vi *ønsker* masse for skåring (egg, banan, løk), legg `gramPerPiece`
   som et kildebelagt faktatall med `AttributeProvenance` (ADR 0007). Telte ingredienser uten kilde holdes
   da utenfor publiserbare masse-baserte skårer (gaten finnes allerede), men kan fortsatt vises og brukes.

   Hvilke vekter som er i bruk, og hvordan de velges, står i [vekt per stykk](vekt-per-stykk.md).

## Oppsummert prinsipp

Vis råvaren slik brukeren faktisk håndterer den. Konverter til masse **kun internt og kun når det er
sporbart**, og la skåringen degradere ryddig når masse ikke finnes – uten å blokkere visning eller
matlagingsopplevelse.
