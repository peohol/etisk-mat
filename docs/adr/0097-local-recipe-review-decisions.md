# ADR 0097: Lokal beslutningskilde for `apply-recipe-reviews` (Supabase-fritt admin-håndtrykk)

Status: akseptert
Dato: 2026-06-17

> Tillegg til **ADR 0082** (oppskrifts-review-beslutninger i Supabase). Endrer ikke datamodellen
> eller den deterministiske planleggeren – bare HVOR admins beslutning kan komme fra.

## Kontekst

ADR 0082 la admins «godkjenn/forkast»-beslutning for `needs_review`-oppskrifter i Supabase, og
`pnpm pipeline apply-recipe-reviews` leste den derfra for å realisere `needs_review → reviewed →
published`/`rejected` på fil-køen. Selve effektueringen er Supabase-fri (ren planlegger +
fil-stores); Supabase var bare *lageret* for beslutningen.

Repo-eier ønsker å holde de sensitive Supabase-nøklene UTE av kjøremiljøer (særlig de skybaserte
agent-øktene). Uten nøkler kunne en `needs_review`-oppskrift ikke publiseres i det hele tatt, selv
om alt annet i pipelinen kjører uten eksterne nøkler (fil-håndtrykk, ADR 0053). Det var en unødig
hard kobling: admin-beslutningen er bare to bit (godkjent/forkastet) og trenger ikke en database.

`handleApplyRecipeReviews` tok allerede en **injiserbar** beslutningskilde (`options.decisions`) –
brukt i tester. Det manglet bare en CLI-vei til å oppgi beslutningen lokalt.

## Beslutning

`apply-recipe-reviews` får en LOKAL beslutningskilde via CLI-flagg, i tråd med fil-håndtrykk-
filosofien (ADR 0053/0095):

```
pnpm pipeline apply-recipe-reviews --approve <id[,id]> [--reject <id[,id]>] [--note "…"] [--dry-run]
```

- `buildLocalRecipeReviewDecisions(...)` (ren, testet) bygger validerte `RecipeReviewDecision`-er
  fra flaggene – nøyaktig samme domeneobjekt Supabase-porten ville levert (`reviewedBy` settes til
  «lokal-admin (CLI)»).
- `staticDecisionsPort(decisions)` mater dem inn gjennom det eksisterende injeksjonspunktet.
- Uten `--approve`/`--reject` brukes Supabase-porten som før (uendret default).

Alt nedstrøms er identisk: den deterministiske planleggeren (`planRecipeReviewApplication`), status-
overgangene, skåre-påføringen og `RejectedCandidate`-arkivet. Beslutningen er fortsatt admins
verdikt – den «overstyrer publiseringsgaten» (jf. `RecipeReviewDecision`-skjemaet); den oppgis bare
lokalt i stedet for via Supabase.

## Konsekvenser

- En `needs_review`-oppskrift kan publiseres/forkastes **uten Supabase-nøkler** i miljøet.
- For å få FERSKE skårer på en oppskrift som ble holdt tilbake under en eldre formel: publiser med
  `--approve` (admin-override) og kjør deretter `pnpm pipeline reassess` (re-inntar published →
  evidence_gathered → re-skåring → re-publisering med gjeldende formler).
- Det lokale sporet logger ikke til Supabase (intet varig revisjonsspor der). Når Supabase er
  tilgjengelig er den fortsatt default og foretrukket for sporbarhet.
- Samme mønster kan senere gis til ingrediens-review (ADR 0066/0067), som har samme avhengighet.
