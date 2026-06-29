# ADR 0130: Deklarativt datalån mellom ingredienser (næring + tetthet)

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: `packages/domain/src/ingredientDataBorrow.ts`,
  `packages/domain/src/enteredEvidence.ts` (`buildBorrowedNutritionEvidence`, ADR 0115).
  Bygger på ADR 0127/0128/0129 (ad-hoc-lån som dette generaliserer). CLAUDE.md-prinsipp 9
  (deterministiske tall) + 1 (provenance) + 8 (aggregering fra underliggende data).

## Kontekst

Mange råvarer mangler en egen oppføring i Matvaretabellen (limesaft, kajennepepper, …) eller mangler
bare tetthet. I kcal-skalerings-arbeidet (ADR 0126–0129) løste vi dette AD HOC per ingrediens:
kajennepepper fikk lånt næring fra chilipulver via en statisk admin-bevis-fil, og limesaft fikk tetthet
fra en FAO-rad. Det fungerte, men:

- **Ikke deklarativt/skalerbart:** hvert tilfelle var håndlagd, ikke en gjenbrukbar kobling.
- **Web-only-skjørt:** den statiske kajennepepper-fila virket bare i web-bundlet, ikke i worker-skåringen
  (Codex-funn i #366), så datahullet kunne gjenoppstå utenfor web-stien.

Repo-eier ba om en ordentlig funksjon: behold ingrediensen, men LÅN næring (og evt. tetthet) fra en
lignende ingrediens som finnes i korpuset – definert ÉN gang og gjeldende i ALLE oppskrifter, med en
brukervennlig «lånt fra X»-forklaring (med lenke) på ingredienssiden. Kun næring/tetthet – IKKE miljø/
dyrevelferd (overføres ikke på samme måte).

## Beslutning

Innfør en DEKLARATIV `IngredientDataBorrow` (domene): `{ ingredientId, nutritionFromId?, densityFromId?,
rationale }`. Skjemaet håndhever minst én utlåner og forbyr selv-lån. En ren funksjon
`expandIngredientDataBorrows(borrows, ctx)` utvider lånene til konkrete lånte bevis + tetthet, nøklet på
låntaker-id:

- **Næring:** `buildBorrowedNutritionEvidence` (ADR 0115) re-nøkler utlånerens næringsbevis til
  låntakeren, beholder kilden, men senker confidence og merker «lånt».
- **Tetthet:** utlånerens tetthet brukes (med utlåner-id bevart for kildelenke).

Funksjonen er REN (tar utlånernes data inn, henter ingenting), så den kan kjøres LIKT i web-visningen og
worker-skåringen – dynamisk overalt, ikke bare i web-bundlet.

**Avgrensning:** kun næring + tetthet. Miljø og dyrevelferd er bevisst utelatt (en analog råvare deler
ikke nødvendigvis miljø-/velferdsprofil).

## Slices

- **Slice 1 (denne):** domene-primitivet – `IngredientDataBorrow`-skjema + `expandIngredientDataBorrows`
  + tester. Additivt, ingen atferdsendring.
- **Slice 2:** kuratert register (limesaft → sitronsaft, kajennepepper → chilipulver) med håndheving av
  at utlåneren finnes i korpuset; anvend i web (oppskrifts- + ingrediensskåring) og vis «lånt fra X»-
  banner med lenke på ingredienssiden; migrér de eksisterende ad-hoc-lånene (#366/#127) hit.
- **Slice 3:** anvend i worker-pipeline-skåringen, så lånet gjelder også utenfor web-bundlet.

## Sporbarhet (prinsipp 1 + 9)

Utlåneren må være en ekte korpus-ingrediens (håndheves i registeret, slice 2), så brukeren kan følge
lenken til kilden. Lånte tall er deterministiske (fra utlånerens kildebelagte data, ingen LLM), bærer
utlånerens kilde, og er eksplisitt merket som analoge/lånte med lavere confidence.
