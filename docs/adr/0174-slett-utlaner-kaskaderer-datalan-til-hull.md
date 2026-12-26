# ADR 0174: Sletting av en datalån-utlåner kaskaderer lånet til hull hos låntakerne

- Status: Akseptert
- Dato: 2026-07-08
- Relaterte: `packages/domain/src/ingredientDataBorrow.ts` (`dropBorrowsFromDeletedLenders`),
  `apps/web/src/lib/supabase/ingredient-data-borrow.ts` (`loadActiveBorrowExpansion`),
  `apps/web/src/lib/ingredient-deletability-core.ts`, `apps/web/src/lib/ingredient-admin-data.ts`,
  `apps/web/src/app/ingredienser/[slug]/admin-data-actions.ts` (`deleteUnusedIngredient`).
  Endrer ADR 0167 (slett-vakt). Bygger på ADR 0130/0131 (deklarative datalån) og «Mangler»-systemet
  (ADR om automatisk hull-deteksjon, `ingredient-gaps.ts`).

> **Oppdatert av ADR 20261226-ggqg:** lagrede lån fjernes ikke lenger når utlåneren slettes; de beskjæres ved
> lesing, så en angret sletting gir dem tilbake.

## Kontekst

Et deklarativt datalån (ADR 0130/0131) lar en ingrediens som mangler egen næring/tetthet i
Matvaretabellen LÅNE disse fra en lignende korpus-ingrediens (utlåner). Lånet peker på utlåneren med
`nutritionFromId`/`densityFromId`.

Konkret feil som utløste dette: pipeline-utkastet **«Yoghurt naturell»** (`ing-yoghurt`) låner både
næring og tetthet fra Matvaretabellen-ingrediensen **«Yoghurt, naturell»** (`ing-mvt-yoghurt`) via et
KODE-seedet lån (`INGREDIENT_DATA_BORROWS`). Admin slettet «Yoghurt» fra katalogen (den ligger i
`ingredient_admin_state` som slettet). Da oppsto tre problemer:

1. **Lånet ble hengende på en død kilde.** Runtime-utvidelsen bygde fortsatt tettheten fra fixturen
   (slett-overlegget filtrerer katalogen, ikke datalån-utvidelsen), så «Yoghurt naturell» viste
   «Tetthet lånt fra Yoghurt →» med en lenke til en ingrediens som ikke lenger finnes.
2. **Admin fikk ikke «låst opp» lånet.** Det var et SEED-lån, og admin-flaten lar bare DB-lån fjernes
   («Fjern lånet»); seed-lån kan kun overstyres. Det fantes ingen vei til å bryte lånet.
3. **Slett-vakten (ADR 0167) forbød egentlig å slette en aktiv utlåner** – men her var utlåneren alt
   slettet, så låntakeren stod fast med et dødt lån ingen kunne rydde.

Repo-eier ba om det generelle prinsippet: sletter man en ingrediens andre låner fra, skal låntakerne
oppdateres automatisk og stå igjen med **hull** som fylles på vanlig måte via mangler-systemet.

## Beslutning

**Et lån mot en slettet utlåner er ikke et gyldig lån.** Det håndheves ved å BESKJÆRE lån-settet mot
settet av slettede ingredienser før det utvides – én ren regel som dekker både seed- og DB-lån.

1. **Ren domenefunksjon `dropBorrowsFromDeletedLenders(borrows, deletedLenderIds)`**
   (`packages/domain`): stryker en nærings- eller tetthetsdel hvis utlåneren er slettet. Forsvinner
   begge delene, faller hele lånet bort – låntakeren mister lånet og står igjen med hull.

2. **Runtime-beskjæring i web** (`loadActiveBorrowExpansion`): union-en DB∪seed beskjæres mot
   `loadDeletedIngredientKeys()` (slett-overlegget) FØR utvidelse. Alle live-flater (ingredienssiden,
   «Mangler»-oversikten, oppskriftsskåringen i web) går gjennom denne, så et dødt lån forsvinner
   overalt samtidig – uten migrering og uten ny deploy for eksisterende slettinger. Yoghurt naturell-
   feilen løses av selve koden: `ing-mvt-yoghurt` ligger alt som slettet, så lånet beskjæres bort og
   næring + tetthet dukker opp som hull i «Mangler».

3. **Slett-vakten slipper utlånere gjennom** (`ingredientDeletability`, endrer ADR 0167): å være aktiv
   utlåner blokkerer ikke lenger sletting. En ubrukt ingrediens kan slettes selv om andre låner fra
   den; kaskaden gjør resten. De øvrige vaktene (brukt i en live oppskrift, står i en pipeline-
   publisert-men-ikke-live oppskrift) består.

4. **DB-kaskade ved sletting** (`deleteUnusedIngredient`): etter sletting ryddes den slettede bort som
   utlåner fra de PERSISTERTE DB-lånene – hele lån-raden slettes hvis den var eneste utlåner, ellers
   patches bare den døde delen bort. Beste innsats; runtime-beskjæringen dekker visningen uansett, så
   dette er hygiene mot døde rader (seed-lån finnes ikke som rader og trenger det ikke).

5. **Advarsel før sletting** (admin-UX): ingredienssiden viser hvor mange andre ingredienser som låner
   herfra («N andre ingredienser låner data herfra. Sletter du denne, mister de dataen og blir stående
   med hull …»), på dagligdags norsk uten sjargong, i tråd med admin-flatens prinsipper.

## Konsekvenser

- **Låntakerne får ekte hull, ikke døde lenker.** Hullet fanges automatisk av mangler-systemet (ingen
  innmelding kreves) og fylles på vanlig måte – nytt lån fra en annen utlåner, eller egne data.
- **Seed-lån kan nå brytes uten kodeendring** ved å slette utlåneren; beskjæringen gjør seed-lånet
  inert. Un-slettes utlåneren senere, gjenoppstår seed-lånet (ønsket: sletting er reverserbar).
- **Worker-skåringen** berøres ikke her: den leser utlåner-tetthet direkte fra ingrediens-storen og har
  ingen katalog-slettetilstand. En slettet Matvaretabellen-rad er dessuten fortsatt fysisk gyldig
  kildedata; katalog-slettingen er kuratering, ikke en påstand om at tallet er feil. Skulle worker
  senere konsumere slett-overlegget, gjenbrukes samme rene `dropBorrowsFromDeletedLenders`.
- **Avgrensning:** kun katalog-slettede utlånere (`ingredient_admin_state`) beskjæres. Utlånere er per
  skrive-vakten alltid korpus-ingredienser, som nettopp slettes via dette overlegget, så signalet er
  presist.
