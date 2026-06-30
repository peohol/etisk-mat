# ADR 0138: Agent-klassifisering av kildedyr + auto-innhenting av dyrevelferd

- Status: Akseptert
- Dato: 2026-06-30
- Relatert: ADR 0075 (melkeku-rubrikk + velferds-innhenting), ADR 0076 (acquire-gaps),
  ADR 0124 (substitusjons-forslag: agent → review → persistens), ADR 0135 («Ikke vurdert»),
  ADR 0136 (kildedyr-styrt dyrevelferd), ADR 0137 (sau/lam/geit-rubrikker)

## Kontekst

Kildedyr-styrt dyrevelferd (ADR 0136) + de nye rubrikkene for sau/lam/geit (ADR 0137) gjør at en
animalsk ingrediens kan få en kildebelagt velferdsskår SÅ SNART vi vet hvilket dyr den stammer fra.
Men klassifiseringen (kildedyret per ingrediens) var fortsatt et kuratert kode-seed, og pipelinens
`acquire-gaps` (ADR 0076) PUNTET meieri-velferd til manuell admin-review i stedet for å hente den.

Repo-eiers kjerneprinsipp: en ingrediens fra et dyr uten velferdsdata skal få dataen HENTET fra
kildene – admin-review er siste utvei, kun når ingen godkjent kilde dekker dyret.

Prinsipp 9 er ufravikelig: LLM-en tolker KUN tekst (hvilket dyr ingrediensen kommer fra). Selve
velferdstallene er deterministiske og transkriberes fra rubrikken (Animalia «Kjøttets tilstand»).

## Beslutning

Speiler substitusjons-mønsteret (ADR 0124): agent FORESLÅR → valideres → broes til persisterbar modell.

### 1. Versjonert prompt `welfare-source-classification@0.1.0`

`welfareSourceClassificationPrompt` (`@etisk-mat/prompts`): gitt en ingrediens (navn + kategori + ev.
beskrivelse) foreslå ETT kildedyr fra `WelfareSourceAnimal`-vokabularet, ELLER «usikker» (`null`) når
opphavet er tvetydig. Forbyr velferdstall (kun tekst-tolkning). Norsk bokmål.

### 2. Domeneskjema + bro

- `WelfareSourceSuggestion`/`WelfareSourceSuggestionResult` (`@etisk-mat/domain`): agent-output bundet
  til `WelfareSourceAnimal` (oppdiktet/ikke-rubrikk-dekt dyr avvises av Zod-enumet) og til ingrediensen
  (`welfareSourceSuggestionSchemaFor`). `status` kan aldri være `published`. `sourceAnimal: null` =
  «usikker».
- `buildWelfareSourceFromSuggestion(suggestion, ctx)` → validert `IngredientWelfareSource` med
  `provenanceRunId` (nytt valgfritt felt) for sporbarhet til agent-kjøringen. KASTER for «usikker»-
  forslag: tvetydig opphav auto-innhentes aldri (ADR 0135).

### 3. Frakoblet workflow + run-type

`suggestWelfareSource(input, client)` (`apps/worker`, speiler `suggestSubstitutions`): bygger prompt →
`runAgent` → validerer → `ProvenanceRun`. Ny run-type `welfare_source_classification` (Zod-enum +
migrasjon på `provenance_runs.run_type`-CHECK).

### 4. Auto-innhenting i acquire-welfare/acquire-gaps

Når kildedyret er KJENT og rubrikk-dekt (et entydig forslag, eller en kjent klassifisering), BYGGES
velferdsbeviset deterministisk fra rubrikken og legges inn (auto) – ikke flagget til admin. Bare når
dyret er ukjent/«usikker»/uten rubrikk/uten kildedekning → admin-review (`missing_welfare`).
Generaliserer den melkeku-spesifikke `acquire-welfare` (ADR 0075) til hele kildedyr-vokabularet via en
acquired-fixture som bærer `sourceAnimal` per ingrediens (uniones inn i `INGREDIENT_WELFARE_SOURCES`).

## Konsekvenser

- Pipelinen punter ikke lenger meieri-velferd til admin når kildedyret er kjent: kumelkprodukter,
  egg, sau/lam og geit får velferd auto-innhentet fra riktig rubrikk.
- Modellen velger bare kildedyret; tallene er deterministiske (prinsipp 9).
- En «usikker»-klassifisering (eller et dyr uten rubrikk, f.eks. gris) går til admin-review og forblir
  «Ikke vurdert» (ADR 0135) til den er avklart – aldri en feil verdi.
- LIVE modell-tilkobling (ADR 0053) og DB/admin-redigering av kildedyr (speiler ADR 0131) er egne,
  senere slices; workflowen er frakoblet til modellleverandør er valgt.
