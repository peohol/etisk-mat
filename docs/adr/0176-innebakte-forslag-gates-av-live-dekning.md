# ADR 0176: Innebakte «fyll hull»-forslag gates av LIVE dekning, ikke et stillbilde fra bundlingen

- Status: Erstattet av ADR 20261226-14sp
- Dato: 2026-07-15
- Relaterte: `apps/web/src/data/ingredient-gaps.ts` (`computeCoveredDimensionKeys`,
  `computeIngredientGaps`), `apps/web/src/data/agent-gap-fill-suggestions.ts`
  (`buildGapFillReviewItems`, `buildNutritionGapPointers`),
  `apps/web/src/app/admin/gaps/page.tsx`, `apps/web/src/data/admin-tasks.ts`.
  Bygger på ADR 0147 (innebakte gap-fill-forslag), ADR 0152 (mangler-oversikten / automatisk hull-
  deteksjon) og ADR 0174 (slett-kaskade → egne Matvaretabellen-tall for «Yoghurt naturell»).

## Kontekst

Admin-flaten «Mangler og forslag» har to slags nærings-/data-signaler:

1. **Innebakte agent-forslag** (ADR 0147): `agent-gap-fill-suggestions.generated.json` er et STILLBILDE
   av hva en agent-kjøring fant på et gitt tidspunkt. Hvert forslag ble tidligere kun luket bort hvis
   det var eksplisitt godkjent (`approvedKeys`), valgt bort (`dismissedKeys`) eller BAKT med statusen
   `already_present` (`isAlreadyCovered`).
2. **Automatisk hull-deteksjon** (`computeIngredientGaps`, ADR 0152): leser de SAMME live-kildene som
   selve ingredienssiden (korpus-næring, impact-miljø/-velferd, Kassalapp-pris) og vet til enhver tid
   hva som faktisk mangler.

Feilen repo-eier meldte: **«Yoghurt naturell» (`ing-yoghurt`)** ble fortsatt vist under «Mangler
næringsinnhold» med teksten «… fylles ved å la ingrediensen «låne» næring fra en svært lik ingrediens
…», SELV OM ingrediensen nå henter egne næringstall fra Matvaretabellen. Årsak: etter ADR 0174 ble
datalånet fjernet og ingrediensen «forfremmet» til egne, kildebelagte Matvaretabellen-tall (matvarekode
01.011, 24 næringsbevis). Men det innebakte forslaget ble laget FØR dette, med `acquisition.status:
"ambiguous"` – ikke `already_present`. Dermed så verken `approvedKeys` (ikke et datalån, ikke admin-
bevis), `dismissedKeys` eller `isAlreadyCovered` at hullet var borte, og den foreldede pekeren overlevde.

Dette er et SYSTEMISK problem, ikke et enkeltilfelle: `already_present` fanger bare data som fantes ved
BUNDLE-tidspunktet. Enhver ingrediens som får data ETTERPÅ (egne korpus-tall, et nytt Kassalapp-
snapshot, en kaskadert velferds-/miljøkilde) vil trippe den samme feilen for hvilken som helst dimensjon
(næring, pris, miljø, dyrevelferd). Det bryter et ufravikelig prinsipp i CLAUDE.md: **admin skal aldri
bes om å reviewe noe som allerede er i orden.**

## Beslutning

**De innebakte forslagene gates av den AUTORITATIVE, live dekningen – nøyaktig samme signal som
ingredienssiden og `computeIngredientGaps` bruker – ikke av et stillbilde fra bundlingen.**

1. **Ny dekningsberegning `computeCoveredDimensionKeys(ingredients?)`** (`ingredient-gaps.ts`):
   returnerer `gapKey(id, dimensjon)` for HVER (ingrediens, område) som allerede har data. En dimensjon
   regnes som «dekket» når den IKKE er blant `missingGapDimensions(...)` – altså samme definisjon som
   hull-lista, bare invertert. Dekningen måles med den utdelte, delte kjernen
   `ingredientDimensionCoverage(...)` som `computeIngredientGaps` også bruker, så «mangler» og «finnes»
   umulig kan sprike. LIVE (UUID) ingredienser med EGNE bevisrader i DB bruker `loadLiveIngredientCoverage`
   – nøyaktig samme utledning som live-detaljsiden (`deriveLiveIngredientDimensions`: hovedbevis union
   admin-godkjente bevis) for ALLE dimensjoner (næring, miljø, velferd, pris) – mens korpus-ingredienser
   (uten DB-bevis) bruker den korpus-baserte kjernen. Slik speiler dekningen alltid den siden ingrediensen
   faktisk vises på. `getLiveIngredients` er nå `react`-cache-memoisert, så ingredienslisten og
   dekningsberegningen deler ett DB-oppslag per forespørsel.

4. **Et innsendt hint gjenåpner kun et IKKE-godkjent hull** (`admin/gaps/page.tsx`): godkjenning rydder
   «sendt til agentene»-hintet best-effort (feilen ignoreres), så et hint som blir hengende etter en
   VELLYKKET godkjenning er grums, ikke en bevisst gjen-innsending. Derfor gjenåpner et innsendt hint bare
   en dimensjon som ikke allerede er godkjent (`approvedKeys`), så et rydde-uhell ikke får et allerede
   godkjent forslag til å dukke opp igjen.

2. **Byggerne tar et `coveredKeys`-sett** (`buildGapFillReviewItems`, `buildNutritionGapPointers`): et
   forslag hvis nøkkel er dekket, hoppes over. `isAlreadyCovered` (det bakte `already_present`) beholdes
   som billig, komplementær vakt for ingredienser vi ikke kan måle dekning for, men er ikke lenger den
   eneste beskyttelsen.

3. **Både «Mangler»-siden og admin-indikatoren** (`admin/gaps/page.tsx`, `admin-tasks.ts`) sender inn
   dekningsnøklene, så en foreldet mangel verken vises som kort ELLER telles i menytallet. Siden trekker
   fra bevisst GJENÅPNEDE hull (`reopenedKeys`), så en admin som med vilje ba om en ny kjøring fortsatt
   ser resultatet selv om data finnes.

## Konsekvenser

- **«Yoghurt naturell»-feilen forsvinner av seg selv.** Ingrediensen har egne næringstall live →
  nærings-nøkkelen er dekket → den foreldede pekeren skjules umiddelbart, uten å røre selve bundlen.
- **Feilen kan ikke gjenoppstå for andre ingredienser eller dimensjoner.** Uansett hvordan et forslag
  ble bakt, gates det nå av «finnes dataen nå?». Prisen/miljøet/velferden luftes på samme måte.
- **Kilden til sannhet er én.** Innebakte forslag er heretter kun HINT om HVA som kan fylles og HVORDAN;
  om det fortsatt MANGLER avgjøres alltid av det samme live-signalet som ingredienssiden viser.
- **Kostnad:** admin-flatene er `force-dynamic` og lav-trafikk (én innholdsredaktør); den ekstra
  dekningsberegningen gjenbruker `react`-cachede lastere og er ubetydelig.
- **Avgrensning:** byttealternativ-forslagene (ADR 0124/0140) gates allerede av live oppskrift-visning +
  lagrede substitusjoner (`valid`/`alreadyApplied`) og er derfor ikke en del av denne klassen. Et
  velferdsforslag for en ikke-kvalifisert ingrediens (utenlandsk meieri o.l.) filtreres fortsatt av
  kvalifiserings-vakten; dekningsgaten er et tillegg, ikke en erstatning.
