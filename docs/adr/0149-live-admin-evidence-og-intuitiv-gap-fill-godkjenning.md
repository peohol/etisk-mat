# ADR 0149 – Live admin-bevis og intuitiv «fyll hull»-godkjenning

- Status: akseptert
- Dato: 2026-07-01
- Kontekst-ADR-er: 0113 (`enter_data`), 0131 (DB∪seed live-utvidelser), 0147 (gap-fill-agent),
  samt CLAUDE.md-prinsippet «Admin-flatens UX» (ikke-teknisk admin, alt teknisk i bakgrunnen).

## Kontekst

«Fyll hull»-agenten (ADR 0147) foreslår en verdi for et ingrediens-hull (pris/miljø), hentet
DETERMINISTISK av kode mot en godkjent kilde. Slice 4a materialiserte et godkjent forslag via et
worker-steg (`pnpm agent gap-fill approve`) som skrev til committede fixtures – men det krever en
terminal og en deploy. Det bryter med admin-UX-prinsippet: admin er en ikke-teknisk innholdsredaktør
som skal kunne godkjenne med ett klikk i UI-et, uten terminal, Git eller kunnskap om hva som skjer bak.

## Beslutning

### 1. Admin-godkjente bevis lagres LIVE i Supabase og union-es inn i skåringen

Ny tabell `ingredient_admin_evidence` (RLS på, service-role) lagrer validerte `EvidenceItem`-er.
Repository `SupabaseIngredientAdminEvidenceRepository` (`replaceFor`/`deleteFor`/`list`) validerer hvert
bevis mot Zod og at det er bundet til ingrediensen + dimensjonen. En request-cachet lesehjelper
(`loadActiveAdminEvidenceByIngredientId`) union-es inn i ingrediens-skåringen ved siden av de kuraterte
datasettene – NØYAKTIG samme «DB∪seed live»-mønster som datalån (ADR 0131), kildedyr og
live-substitusjoner. Union-punktene: `ingredientImpactScores` (miljø/velferd), `ingredientPriceView`
(pris) og `publishedIngredientNutrition`, tråkket gjennom ingredienssiden OG hull-detektoren
(`computeIngredientGaps`), så et godkjent forslag teller UMIDDELBART og hullet forsvinner – uten deploy.

Alle nye parametre er valgfrie med tomt default, så statiske stier og tester er upåvirket.

### 2. Godkjenning skjer med ett klikk i admin-flaten (ingenting teknisk)

`/admin/gap-fill` viser forslagene i KLARTEKST (ingen sjargong, ingen ids/prosenter/kommandoer): «‹X›
mangler pris/klima- og miljøtall» + den foreslåtte verdien, med «Godkjenn og legg inn» / «Ikke nå».
Server-handlingen `approveGapFill` (admin-gatet) bygger de deterministiske bevisene fra forslagets
allerede-hentede kandidat (`buildGapFillEvidence`: pris → ett `nok`/`per_kg`-bevis; miljø → de fem
P&N-per-kg-bevisene), skriver dem via repositoryet og lukker hintet. `dismissGapFill` skjuler hullet.
Allerede godkjente (bevis finnes live) eller skjulte forslag faller av lista automatisk.

Prinsipp 9 er bevart: tallet kommer fra kode mot en godkjent kilde (hentet ved forslags-tidspunktet),
aldri fra modellen. Admin gjør kun selve godkjenningen.

### 3. Omfang: pris + miljø nå; næring/velferd i egne spor

Pris og miljø har en ren, deterministisk bevis-bygger og godkjennes herfra. Næring (krever
kanonisering/datalån, ADR 0130) og dyrevelferd (kildedyr-registeret, ADR 0138) har egne flater og
materialiseres IKKE som `enter_data` her – de vises ikke i denne lista.

## Konsekvenser

- Worker-steget `gap-fill approve` (slice 4a) er ikke lenger den primære veien; det består som et
  utvikler-/batch-verktøy, men admin bruker web-flaten. Det committede fixture-sporet er uendret.
- Web skriver nå kildebelagte bevis til Supabase (via service-role, admin-gatet) – første gang admin-
  flaten produserer skårende data live. Idempotent via deterministiske bevis-ids.
- `ingredient_admin_evidence` må kjøres mot DEV (migrate-supabase-development.yml).
