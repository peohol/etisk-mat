# ADR 0054: Uspesifiserte ingrediensmengder og seksjonsinndelt ingrediensliste

- Status: Akseptert
- Dato: 2026-06-12
- Relatert: ADR 0006 (mengdekonsistens), ADR 0029 (valgfri kanonisk masse for `stk`),
  ADR 0052 (oppskriftspipelinen), ADR 0053 (Routine-kjøring),
  `docs/product/natural-and-count-quantities.md`

## Kontekst

Den første Routine-kjøringen av repo-eiers lasagneoppskrift viste tre hull i datamodellen og
agentinstruksene:

1. **Noen mengder er reelt uspesifiserte.** «Masse basilikum», «salt etter behov», «olivenolje til
   steking» og antall lasagneplater (avhenger av formstørrelse og antall lag) har ingen fast mengde.
   Agenten gjorde et hederlig forsøk på å *estimere* mengder, men det er gjetting – og gjetting er
   nettopp det plattformen ikke skal drive med. Slike linjer skal heller ikke porsjonsskaleres i
   oppskriftsmodulen.
2. **Ingredienser kan være nevnt kun i fremgangsmåten.** Kilden brukte ost («dryss ost oppå») og
   lasagneplater i trinnene uten å liste dem i ingredienslisten. De må inn i ingredienslisten,
   ellers blir lista ufullstendig (handleliste, skåring, «finn frem»-steget).
3. **Ingredienslister har ofte komponenter.** Kilden delte lista i «Tomatsaus» og «Hvit saus» –
   nyttig informasjon om at delene tilberedes hver for seg, som ble flatet bort.

## Beslutning

### 1. Eksplisitt markør for uspesifisert mengde

`RecipeIngredient` får `unspecifiedQuantity: z.literal(true).optional()`, og
`displayQuantity`/`displayUnit` blir valgfrie med denne invarianten (Zod-superRefine):

- `unspecifiedQuantity: true` → **ingen** av mengdefeltene (`displayQuantity`, `displayUnit`,
  `canonicalQuantity`, `canonicalUnit`) kan oppgis. Doseringshintet legges i `note`
  («etter behov», «masse», «til steking») og vises etter navnet.
- Uten markøren er `displayQuantity` + `displayUnit` **påkrevd** som før (og ADR 0006/0029-reglene
  gjelder uendret).

Markøren er bevisst `literal(true)` i stedet for «bare utelat mengden»: en agent som *glemmer*
mengden skal få valideringsfeil, ikke en stille godkjent «uspesifisert» linje.

### 2. Ingredienser nevnt i trinnene skal inn i lista

Prompt-regler (versjonert):

- **Ekstraksjon** (`recipe-extraction@0.2.0`): ingredienser som kun nevnes i fremgangsmåten er også
  fakta – de tas med som egne `ingredientLines` med kildens ordlyd.
- **Standardisering** (`recipe-standardization@0.5.0`): bruker et trinn en ingrediens som mangler i
  lista, legges den til (med `unspecifiedQuantity` når kilden ikke oppgir mengde). Trinnene skal
  aldri bruke ingredienser som ikke står i lista.

### 3. Seksjonsinndelt ingrediensliste

- `RecipeIngredient` får `section: z.string().min(1).optional()` – et kort seksjonsnavn på bokmål
  («Tomatsaus», «Hvit saus»). Lista forblir **flat** (alle konsumenter som itererer
  `recipe.ingredients` er uendret); presentasjonslaget grupperer på `section` i
  første-forekomst-rekkefølge, og linjer uten seksjon vises samlet uten overskrift.
- `ExtractedRecipe` får valgfri `ingredientSections: { name?, lines }[]` for tapsfri gjengivelse av
  kildens inndeling. Flatet ut må seksjonene være identiske med `ingredientLines` (håndheves i
  skjemaet), slik at `ingredientLines` forblir den kanoniske lista for dedup m.m.

Et strukturert alternativ (`ingredients` som liste av seksjoner med under-lister) ble vurdert og
forkastet: det hadde brutt alle eksisterende konsumenter (skåring, dedup, repository, visning) for
en ren presentasjonsgevinst.

## Konsekvenser

- **Skåring/masse:** uspesifiserte linjer mangler kanonisk masse og degraderer via det eksisterende
  `missing_canonical_mass`-løpet (ADR 0029): ingen massebidrag, lavere dekning – ærlig usikkerhet i
  stedet for gjettede gram.
- **Porsjonsskalering:** uspesifiserte linjer skaleres ikke (det finnes ingen mengde å skalere);
  matlagingsmodusens «finn frem»-steg viser dem uten mengde.
- **Persistens (`recipe_ingredients`):** `display_quantity`/`display_unit` gjøres `nullable`
  (NULL-paret ER uspesifisert-markøren i DB – ingen egen kolonne), ny `section`-kolonne, og en
  samlet CHECK speiler domeneinvarianten (deterministiske enheter krever kanonisk masse;
  uspesifiserte linjer kan ikke ha den). RPC-ene utvides med `section`.
- **Estimering:** agenten skal ikke lenger estimere uspesifiserte mengder. Vil vi senere ha
  *interne* estimater for skåringsdekning (f.eks. typisk mengde lasagneplater per form), er det en
  egen, kildebelagt mekanisme – ikke en del av oppskriftens mengdefelter.
