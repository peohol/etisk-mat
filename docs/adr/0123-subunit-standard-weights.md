# ADR 0123: Kildebelagte delenhets-standardvekter (gram per fedd/skive/båt) fra Matvaretabellens porsjonsdata

- Status: Akseptert
- Dato: 2026-06-28
- Relaterte: ADR 0099 (telte delenheter `countedUnit`), ADR 0060/0092 (`gramPerPiece` fra Matvaretabellens
  porsjonsdata), ADR 0073/0051 (Matvaretabellen-API + kildegodkjenning), ADR 0119 (`displayUnitOptions`),
  masselaget `packages/scoring/src/mass.ts`, `packages/matvaretabellen/src/mapFood.ts`. CLAUDE.md-
  prinsipp 7 (enheter) + 9 (deterministiske tall).

## Kontekst

ADR 0099 innførte `countedUnit` (norsk bokmål «fedd»/«skive»/«båt») for `stk`-linjer som teller navngitte
DELER av en hel vare. Masselaget hopper da bevisst over hel-vare-standardvekten (`gramPerPiece`), fordi
«2 fedd» ikke er «2 hele hvitløk». Konsekvensen var at en delenhet-linje måtte bære en eksplisitt
`canonicalQuantity` i gram, ellers degraderte den til `missing_canonical_mass`. ADR 0099 noterte hullet
uttrykkelig:

> «… et eget kildebelagt standardvekt-per-delenhet (f.eks. gram per fedd) finnes ikke ennå, så dagens to
> korpuslinjer hviler på et uvurdert estimat.»

Repo-eier har nå pekt på kilden: Mattilsynets **«Mål, vekt og porsjonsstørrelser for matvarer»** (Mattilsynet/
UiO/Helsedirektoratet). Ved nærmere undersøkelse ligger denne måle-/porsjonsdataen allerede i
**Matvaretabellens åpne API** (porsjons-feltet `portions`), som plattformen allerede henter, snapshotter og
parser (ADR 0073). Snapshotet inneholder f.eks. for hvitløk: `{ portionName: "fedd", portionUnit: "stk",
quantity: 3, unit: "g" }` – altså nøyaktig «1 fedd = 3 g».

Plattformen UTNYTTER allerede `portions` til masse-faktatall: `resolvePortionMassFacts` utleder
`densityGramPerMl` (fra dl-porsjoner) og `gramPerPiece` (fra HELE-stykk-porsjoner). Den filtrerer i dag
BORT delenhets-porsjonene («skive»/«båt»/«beger» …) nettopp fordi de ikke er hele stykker. Delenhets-vektene
er med andre ord allerede i datasettet – de kastes bare.

## Beslutning

Utled **kildebelagte delenhets-standardvekter** fra de samme `portions`-dataene, og bær dem på ingrediensen
som et nytt valgfritt felt. Ingen ny kilde: samme Matvaretabellen-API, samme NLOD-lisens, samme
deterministiske «tall fra porsjonsdata»-bruk som `gramPerPiece`/tetthet allerede hviler på (CLAUDE.md
prinsipp 9). Delenhets-vektene er samme TYPE faktatall som hel-vare-vekten, bare for en navngitt del.

### 1. Nytt valgfritt felt `gramPerCountedUnit` på `Ingredient`

Et oppslag fra delenhets-etikett (samme vokabular som `RecipeIngredient.countedUnit`, f.eks. «fedd») til
standardvekt i gram. Parallelt med `gramPerPiece`, men nøklet per delenhet siden én ingrediens kan ha flere
(f.eks. «skive» og «båt»). Additivt og valgfritt – ingen eksisterende data brytes. Faktatall som bør ha
`AttributeProvenance` (som `gramPerPiece`).

### 2. Mapping (egen slice): `resolvePortionMassFacts` utvides

Et søsken-uttrekk utleder `gramPerCountedUnit` fra `portions` hvis `portionName` er en gjenkjent delenhet
(«fedd»/«skive»/«båt» …, samme avgrensede vokabular som `countedUnit`), `unit === "g"` og `quantity > 0`.
Hel-vare-grenen (`gramPerPiece`) og tetthets-grenen er uendret.

### 3. Masselaget (egen slice): bruk delenhets-vekten

`resolveIngredientMassGrams` bruker `gramPerCountedUnit[countedUnit]` når `countedUnit` er satt og en
standardvekt finnes, i stedet for å degradere til `missing_canonical_mass`. En eksplisitt
`canonicalQuantity` på linjen har fortsatt forrang (admin-/standardiserings-overstyring). Hel-stykk-linjer
(uten `countedUnit`) er uendret. Provenance-gaten (ADR 0099 §5) godtar da en delenhet-linje når delenhets-
vekten er kildebelagt – akkurat som `gramPerPiece` for hele stykker.

### 4. Visning (egen slice): `displayUnitOptions` (ADR 0119)

Delenhet ↔ g blir en gyldig visningsveksling når en standardvekt finnes, merket som anslag der det trengs.
Hel-vare-vekten brukes aldri for en delenhet (ADR 0099 bevart).

## Konsekvenser

- Delenhets-masser blir KILDEBELAGTE (Matvaretabellen) i stedet for håndlagde estimater. De to hvitløksfedd-
  korpuslinjene (ADR 0099 §3) kan da hvile på et kildebelagt «1 fedd = 3 g» framfor et uvurdert anslag.
- Ingen ny kilde/lisens-beslutning: samme godkjente API, samme bruk som `gramPerPiece` allerede har.
- Rent additivt domenefelt; resten kommer i små slices (mapping → masse → provenance → visning).

## Alternativer vurdert

- **Parse PDF-/ODS-utgaven av «Mål, vekt og porsjonsstørrelser»:** unødvendig – samme tall ligger strukturert
  i API-et plattformen allerede bruker (reproduserbart via snapshot). Forkastet.
- **Hardkode delenhets-vekter i korpuset:** det er nettopp det ADR 0099 ville bort fra (uvurdert estimat).
  Forkastet.
- **Egen visningsenhet «fedd»/«skive»/«båt» i enhetsvokabularet:** forkastet allerede i ADR 0099 (ville utvidet
  det kontrollerte g/ml/ts/ss/stk-vokabularet med ingrediens-spesifikke enheter).

## Tillegg 1.1.2027: stilk, bukett, blad og filet (#1064)

Vokabularet er utvidet med delene Matvaretabellen har vekt for og oppskriftene teller: `stilk` (stangselleri 33 g),
`bukett` (brokkoli 25 g), `blad` (isbergsalat 40 g) og `filet` (laks 125 g). «2 stalks celery» er 66 g, ikke ukjent.

- **Ikke en porsjon.** Bare fedd, skive og båt regnes som én porsjon til servering (`SERVING_PARTS`). En laks til servering
  er fortsatt tabellens egen «porsjon» (175 g).
- **En ingrediens som selv er delen**, som kyllingfilet og laurbærblad, telles i hele stykker uten `countedUnit`.
- **Urter i blader** følger fortsatt ADR 0184 pkt. 19: de vises med antallet og telles ikke.
