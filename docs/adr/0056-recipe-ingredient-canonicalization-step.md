# ADR 0056: Kanoniseringssteget i oppskriftspipelinen (batch per oppskrift)

- Status: Akseptert
- Dato: 2026-06-12
- Relatert: ADR 0052 (pipelinen, steg 8), ADR 0053 (Routine-kjøring), ADR 0055 (deterministisk
  provenance), `packages/domain/src/ingredientCanonicalization.ts`

## Kontekst

Etter ADR 0055 stopper importerte oppskriftsutkast i status `deduped`. Neste steg i statusmaskinen
er kanonisering (`deduped → canonicalized`): oppskriftens ingrediensreferanser (agent-valgte id-er
som `ing-vegansk-kjottdeig`) må kobles til plattformens kanoniske ingredienser – eller opprettes
som nye utkast – før fagagentene kan levere bevis per ingrediens.

Enkelt-workflowen `canonicalizeIngredient` (én modellkjøring per ingrediens) finnes allerede, men
i Routine-fil-håndtrykket ville den kostet én prompt-fil, én svar-fil og én `submit` per
ingrediens (21 rundturer for lasagnen), og kandidatlisten ville blitt sendt 21 ganger.

## Beslutning

### 1. Batch-kanonisering: én modellkjøring per oppskrift

Nytt domeneskjema `RecipeCanonicalizationResult` (`decisions[]`, én per DISTINKT ingredientId)
som håndhever de samme reglene som enkeltskjemaet per element (merge-terskel
`MIN_MERGE_CONFIDENCE` = 0.7, krav til `canonicalIngredientId`/`proposedNameNb`), pluss:
`create_new` krever minst én kategori (Ingredient-utkastet trenger den), og duplikate avgjørelser
for samme referanse avvises. Ny prompt `recipe-canonicalization@0.1.0` og frakoblet workflow
`canonicalizeRecipeIngredients` (run-type `ingredient_extraction`, som enkelt-workflowen).
Enkelt-workflowen beholdes for ingrediensbygging utenfor oppskriftskonteksten.

### 2. Deterministiske låser i steget (`runCanonicalizeStep`)

- **Dekning:** nøyaktig én avgjørelse per distinkt ingredientId – ingen utelatt, ingen ekstra.
- **Mål-lås:** `match_existing` må peke på en id fra kandidatlisten (modell-oppfunnede id-er
  stopper kandidaten, samme mønster som dedup-stegets `duplicateOfRecipeId`-lås).
- **`create_new` beholder oppskriftens id** og slug avledes deterministisk av id-en
  (`ing-vegansk-kjottdeig` → `vegansk-kjottdeig`); modellen foreslår navn/kategorier/aliaser,
  aldri id-er.
- **`needs_review`** på én eller flere referanser stopper kandidaten med forklarende `lastError`
  (ingen delvis fremdrift).

Ved suksess skrives nye ingrediens-utkast (validert `Ingredient`, `status: draft`,
`isExampleData: false`) til `data/pipeline/ingredients/`, og oppskriftens ingredientId-er pekes
om til de kanoniske id-ene (revalidert mot `Recipe`-skjemaet) i både arbeidskopien og det
importerte utkastet.

### 3. Kanonisk korpus: Matvaretabellen + pipeline-utkast (ikke eksempeldata)

Kandidatlisten bygges deterministisk av koden: Matvaretabellen-importens kildebaserte
ingredienser (`@etisk-mat/matvaretabellen`) + tidligere pipeline-utkast i
`data/pipeline/ingredients/`. `@etisk-mat/example-data` er BEVISST utelatt: reelle importer skal
ikke bindes til placeholder-id-er som fjernes når ekte data tar over.

### 4. Ferskhetssjekk (samme mønster som dedup)

Prompten skrives sammen med et korpus-snapshot (`canonicalize.corpus.json`). Har korpuset endret
seg ved `submit` (nytt utkast importert i mellomtiden), regenereres prompten, det utdaterte
svaret slettes, og et nytt svar kreves.

### 5. CLI-flyt

`pnpm pipeline submit --candidate <id> --step canonicalize` (krever status `deduped`).
Dedup-suksess skriver kanoniserings-prompten automatisk; for kandidater som ble `deduped` før
steget fantes (lasagnen), genereres prompten ved første `submit`-forsøk. Manglende svar-fil gir
veiledning i stedet for ENOENT.

## Konsekvenser

- Lasagne-kandidaten kan kanoniseres med ÉN modellrundtur i stedet for 19–21.
- **Utkastet i `recipes/` skrives fortsatt ved dedup-suksess og BEHOLDES mens kanoniseringen
  pågår** (vurdert mot Codex-forslag om å vente til `canonicalized`): `recipes/` er semantisk
  dedup-grunnlag, og en kandidat som venter på kanonisering SKAL blokkere nesten like oppskrifter
  fra andre URL-er (forfilteret fanger bare samme kildeside). Statusen er fortsatt kun `deduped`;
  `recipes/` betyr «importert utkast», ikke «ferdig vurdert» – publiseringsgaten gjelder som før.
  Opprydding av forlatte kandidater hører til en fremtidig manuell forkastningsflyt.
- Aliaser foreslått ved `match_existing` (`aliasesToAdd`) ligger foreløpig kun i
  kanoniserings-artefakten (`runs/` + svar-filen) – å føre dem inn på eksisterende ingredienser
  hører til ingrediensbyggingen (senere steg).
- Tetthet (`densityGramPerMl`), `gramPerPiece`, kosthold og bevis settes IKKE her – det er
  fagagent-/ingrediensbyggings-stegets jobb. Utkastene er bevisst minimale.
- Neste byggesteg i vurderingshalvdelen: fagagent-steget (`canonicalized → evidence_gathered`).
