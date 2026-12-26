# ADR 20261226-j4cn: Oppskrifter kategoriseres i tre dimensjoner med én felles kategoriliste

- Status: Akseptert. Bestilt av repo-eier 26.12.2026 (#825)
- Dato: 2026-12-26
- Bygger på: ADR 0052 (fil-pipelinen), ADR 0141 (publiserte oppskrifter leses fra databasen)

## Kontekst

Filteret i oppskriftsoversikten hadde fire faste «måltider» (Frokost, Middag, Suppe, Gryterett) som ble slått opp
i frie emneknagger. Måltid og rettstype var blandet, de fleste oppskriftene manglet emneknaggen, og ingenting
kontrollerte at en ny oppskrift fikk den.

## Beslutning

1. **Tre uavhengige dimensjoner:** måltid (`meals`), serveringsrolle (`servingRoles`) og rettstype
   (`dishTypes`). En oppskrift kan ha flere verdier i hver.
2. **Én kilde.** `RECIPE_CATEGORY_DIMENSIONS` (`packages/domain/src/recipeCategory.ts`) har id, norsk navn,
   rekkefølge og kriterium. Skjemaet, importprompten, filteret, visningen og verktøyene bygges fra den. En ny
   kategori er én linje der. Id-er er stabile og endres ikke når navnet endres. Kunnskap eier kriteriene.
3. **Lagres i oppskriftsfila** (`categories`). Bare kjente id-er og ingen duplikater godtas. Frie emneknagger
   beholdes for andre egenskaper; en emneknagg som gjentar en kategori, fjernes ved lagring, så ingenting
   vedlikeholdes to steder.
4. **Nettstedet får kategoriene fra repoet.** `sync:reference` legger dem i referansedataene, og de knyttes til
   oppskriften på id når den leses fra databasen. En rettelse virker etter vanlig utrulling.
5. **Serveringsrolle er obligatorisk ved import.** Standardiseringssteget stopper uten minst én. Måltid og
   rettstype kan være tomme. Kategorier som alt er vurdert, beholdes når kilden hentes på nytt.
6. **Innføres i tre trinn**, så ingen publisert oppskrift forsvinner: verktøy og filter, så verdiene for
   oppskriftene som finnes, så kravet om serveringsrolle for alt som publiseres. Kravet ligger i publiseringsreglene
   (`evaluatePublication`, `isReadyForCatalog` og overstyringen i admin), ikke i `Recipe`-skjemaet: oppskriftene i
   databasen har ikke kategorier, og et skjemakrav ville stoppet hele katalogen. Kravet kan ikke overstyres.
7. **Filteret:** ELLER innen en dimensjon, OG mellom dem og de andre filtrene. Antallet per kategori regnes uten
   valgene i egen dimensjon, så det viser hva kategorien ville gitt. Null treff vises nedtonet, men et valg kan
   alltid fjernes. Lagrede valg fra det gamle filteret flyttes til riktig dimensjon når de leses.

## Alternativer

- **Kolonner i databasen:** krever migrasjon, ny seeding og to steder å holde like. Kategoriene settes av
  agentene i filene, og ingen redigerer dem på nettstedet. Kan legges til senere uten å endre formatet.
- **Fortsatt frie emneknagger med navneregler:** ingen kontroll av skrivemåte, og ingen forskjell på en
  oppskrift uten rettstype og en som ikke er vurdert.

## Konsekvenser

- Måltidsplanlegging, forslag til tilbehør og menyer kan bygge på serveringsrolle og måltid uten nye data.
- En oppskrift som ikke er kategorisert, vises som før, men har ingen treff når en kategori er valgt.
