# ADR 0028: Presentasjonsmetadata på oppskrift/ingrediens (tid, pris, kosthold, struktur, rating)

- Status: Akseptert
- Dato: 2026-06-09

## Kontekst

Etter en designgjennomgang (Claude Design) ønsker repo-eier at brukerflaten skal vise mer per
oppskrift, og at oppskriftskortene skal være enklere å skumme:

- **Tid og pris** under tittelen på kort (ikke porsjoner – porsjoner justeres fleksibelt inne i
  oppskriften).
- **Kosthold-tagger** (Vegansk/Vegetarisk/Glutenfri) på kort.
- **Strukturert fremgangsmåte**: Ingredienser, **Utstyr**, **Forberedelser** og **Tilbereding** –
  ikke bare Ingredienser + flat «Fremgangsmåte».
- **Brukerrating** (1–5) vist som snitt med én desimal + antall stemmer, og et normalisert
  histogram på detaljsiden.

Datamodellen (`packages/domain`) er kilden til sannhet for datakontrakter, så disse feltene legges
inn der (ikke ad hoc i appen). v1 har fortsatt ingen database/innlogging, så rating er eksempeldata.

## Beslutning

### `Recipe` (nye, valgfrie/standardiserte felter)

- `totalTimeMinutes?: number` – anslått total tilberedningstid (metadata, ingen kilde påkrevd).
- `pricePerServingNok?: number` – grovt prisanslag per porsjon. Faktatall som **bør** knyttes til en
  priskilde; i v1 vises det tydelig som «grovt anslag» og priskilden er en **kandidat** (ikke
  publiserbar). Anslaget merkes som eksempeldata via `isExampleData` på oppskriften.
- `equipment: string[]` (default `[]`) – utstyrsliste.
- `preparationSteps: string[]` (default `[]`) – forberedelser (mise en place).
- `cookingSteps: string[]` (default `[]`) – selve tilberedingen.
- `steps` beholdes som den **kanoniske, flate** fremgangsmåten (matlagingsmodus bygger fortsatt
  veiledede steg fra `steps` via `buildGuidedSteps`). For strukturerte oppskrifter settes
  `steps = preparationSteps ++ cookingSteps`. Detaljsiden viser den strukturerte varianten når den
  finnes, ellers faller den tilbake til `steps`.

### `Ingredient`

- `diet?: { vegansk: boolean; vegetarisk: boolean; glutenfri: boolean }` – kostholdsegenskaper.
  Oppskriftens kosthold **utledes** (alle ingredienser vegansk ⇒ retten vegansk, osv.); det lagres
  ikke separat på oppskriften.

### `RecipeRating` (nytt skjema)

Eget, lite skjema (ikke innbakt i `Recipe`, fordi rating er bruker-generert og skal lagres separat
når innlogging/DB finnes):

- `recipeId`, `distribution: [int×5]` (antall stemmer per stjernenivå, `[1★..5★]`),
  `isExampleData`.
- Hjelper `recipeRatingStats(distribution) → { count, average }`. Histogrammet normaliseres i UI
  (høyeste søyle = full bredde), så fordelingen er sammenliknbar uavhengig av antall stemmer.

## Konsekvenser

- Alle nye felter er valgfrie eller har standardverdier, så eksisterende data og fikstur-oppskrifter
  validerer fortsatt. To skåringstest-fikstur-oppskrifter fikk de tre nye `[]`-feltene eksplisitt
  (de bygger `Recipe`-typen direkte uten `parse`).
- Pris og rating er **eksempeldata** i v1 og skal ikke fremstilles som reelle tall. Priskilden er en
  kandidat; rating mangler reell stemmegivning til DB/innlogging er på plass.
- Ekte stemmegivning, en reell priskilde, og ev. miljødata er bevisst utenfor denne ADR-en.
