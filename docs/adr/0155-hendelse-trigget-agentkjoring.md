# ADR 0155: Hendelse-trigget agent-kjøring – admin-innsending varsler Routinens API-trigger

- Status: akseptert (2026-07-02)
- Relatert: ADR 0053 (Routine-kjøring på abonnement), ADR 0110/0116 (admin «Ny oppskrift» →
  `recipe_submissions` → intake), beslutning B2 i produksjonsklargjøringsplanen
  (`docs/plans/produksjonsklargjoring.md`, Fase 4).

## Kontekst

Agentene kjøres i dag på tidsplan (Routine, minimum 1-times intervall) eller manuelt. Fase 4 krever at
en ny oppskrift lagt til prosessering UTLØSER en kjøring, uten manuell hånd. B2 avgjorde «god
nok»-varianten: en hendelse som treffer Routinens eksisterende «kjør nå»-API-trigger, innenfor
Routine-takene. Ekte lav-latens (Inngest-serve + betalt modell-tilkobling, ADR 0050) er bevisst utsatt.

To broalternativer ble vurdert:

1. **Supabase DB-webhook** (trigger på `recipe_submissions`-insert via `pg_net`): krever at
   trigger-URL/-hemmelighet lagres i databasen/Vault og en migrasjon som kaller ut av databasen –
   mer bevegelige deler, og hemmeligheten havner utenfor miljøvariabel-regimet.
2. **Web-appen varsler direkte:** admin-innsendingen skjer allerede gjennom en server action i
   `apps/web`; den kan POST-e til trigger-URL-en rett etter vellykket lagring, med konfigurasjon som
   vanlige miljøvariabler i Vercel.

## Beslutning

Alternativ 2. Ny helper `apps/web/src/lib/pipeline-trigger.ts` (`triggerPipelineRun`):

- Leser `ROUTINE_TRIGGER_URL` (+ valgfri `ROUTINE_TRIGGER_TOKEN` som bearer) fra miljøet.
- POST-er `{ reason }` med 5 s timeout. **Best-effort og aldri blokkerende:** uten konfigurasjon →
  stille no-op (`skipped`); nettverksfeil/ikke-2xx → `failed` uten å kaste. Admin-flaten påvirkes
  aldri (CLAUDE.md: alt teknisk skjer i bakgrunnen).
- Kalles fra `createRecipeSubmission` ETTER at innsendingen er trygt lagret i `recipe_submissions`.
  Et tapt varsel betyr bare at Routinens tidsplan-trigger tar kjøringen senere – hendelsen er
  fremskynding, ikke sannhetskilde.

Routinen selv er uendret: den gjør `intake-submissions` + status-løypa som før
(`docs/runbooks/routine-oppskriftsimport.md`).

## Begrensninger (loggført, jf. B2)

- Routines har minimum 1-times intervall og daglig tak (ADR 0053); dette er «reager snart», ikke
  «reager på sekundet».
- API-triggeren må opprettes av repo-eier i Routinen (claude.ai/code/routines) og URL/token legges i
  Vercel-miljøet – se `docs/runbooks/hendelse-trigget-agentkjoring.md` for klikk-for-klikk.
- Underoppskrifter fra `incorporate_subrecipe` opprettes i worker-/CLI-laget og varsler ikke (de tas
  uansett av samme kjøring som effektuerer resolusjonen, eller av tidsplanen).

## Konsekvenser

- Å legge inn en oppskrift i admin starter en agent-kjøring automatisk (innen Routine-taket) når
  trigger-oppsettet er på plass – akseptansekriteriet i Fase 4.
- Ingen nye kjøreveier eller hemmeligheter i databasen; alt følger eksisterende env-regime.
- Når volum krever ekte lav-latens, gjenåpnes Inngest-sporet som egen beslutning (B2).
