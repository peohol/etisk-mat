# ADR 0161: Publiserings-guard i apply-recipe-reviews mot uanvendte review-beslutninger

- Status: Vedtatt
- Dato: 2026-07-03
- Bakgrunn: Codex-review på PR #472 (diskusjon r3519116988); runbook
  `docs/runbooks/routine-oppskriftsimport.md` steg 5 → 6.

## Kontekst

Admins beslutninger lever i to lag: per-problem-resolusjoner (`review_resolutions` i Supabase,
ADR 0102/0103) som `pnpm pipeline apply-review-issues` legger inn i oppskrifts-JSON-en på fil-køen,
og endelige godkjenn/forkast-beslutninger (`recipe_review_decisions`, ADR 0082) som
`pnpm pipeline apply-recipe-reviews` publiserer/forkaster etter.

Rekkefølgen «resolusjoner først, så publisering» var til nå KUN kontraktfestet i runbooken
(steg 5 → 6). Kjøres publiseringen uten at resolusjonene er lagt inn først – en feilkonfigurert
Routine-prompt, en manuell kjøring, eller `--approve`-overstyringen (ADR 0097) – publiseres
oppskriften fra utdatert JSON: admins lagrede rettelser (sett mengde, fjern linje, rett steg …)
er stille utelatt fra det som blir synlig for besøkende.

## Beslutning

`apply-recipe-reviews` får en **belte-og-bukser-guard** (i tillegg til runbook-kontrakten, ikke i
stedet for): en godkjenning **nektes** når kandidaten har lagrede resolusjoner i Supabase for
issues som fortsatt står `open` i `data/pipeline/issues/<candidateId>.json` – altså beslutninger
som ennå ikke er lagt inn i oppskriften. Meldingen sier eksplisitt at
`pnpm pipeline apply-review-issues` må kjøres først, og kommandoen deretter på nytt.

Detaljer:

- **Ren planlegger-logikk:** guarden bor i `planRecipeReviewApplication`
  (`apps/worker/src/pipeline/applyRecipeReviews.ts`) via ny valgfri input
  `unappliedResolutionIssueIds` (kandidat → åpne issue-ids med lagret resolusjon). CLI-laget
  (`applyRecipeReviewsCli.ts`) beregner mappingen: hent resolusjonene, les fil-issuene for
  kandidatene som faktisk kan publiseres (godkjent + `needs_review`), og match `issueId` mot åpne
  issues (`openReviewIssues`). Dermed vises guarden også i `--dry-run`.
- **Gjelder også `--approve`:** den lokale beslutningsstien (ADR 0097) går gjennom samme
  planlegger, så overstyringen er like guardet. I det Supabase-frie håndtrykket kan resolusjonene
  oppgis lokalt med `--resolutions-file <sti>` (samme flagg og format som `apply-review-issues`;
  filen MÅ være en JSON-array – alt annet avvises høyt, aldri stille tom liste).
- **Fail closed i standardløpet, degradering kun i det nøkkelfrie:** kan resolusjonene ikke
  hentes, stopper kommandoen uten å skrive noe (`onGuardCheckFailure: "abort"`, default) – i
  standardløpet kommer beslutningene fra samme Supabase, så en resolusjons-spesifikk feil
  (RLS/skjema/nett) er reell og må rettes, ikke omgås. KUN i det Supabase-frie lokale håndtrykket
  (`--approve`/`--reject` uten nøkler, ADR 0097) setter CLI-en `"warn"`: der kan guarden ikke se
  noe å sjekke, og publiseringen fortsetter med en tydelig advarsel i stedet for å blokkere hele
  det nøkkelfrie løpet. Feil ved lesing av selve issue-filene fanges IKKE – en korrupt issue-fil
  stopper kommandoen (fail closed) i stedet for å avvæpne guarden.
- **Kun publisering guardes.** Forkasting (`rejected`) publiserer ingenting utdatert og går som
  før. Guarden løsner av seg selv: når `apply-review-issues` har kjørt, står issuene som
  `resolved`/`dismissed` i fila, og neste `apply-recipe-reviews` publiserer normalt (idempotens
  bevart).

## Konsekvenser

- En godkjent kandidat kan ikke lenger publiseres forbi admins egne, ennå ikke innlagte
  rettelser – uansett hvordan kommandoen startes.
- En resolusjon som `apply-review-issues` vedvarende hopper over (f.eks. ugyldig payload) vil
  holde kandidaten tilbake til admin endrer/erstatter beslutningen – det er ønsket «fail
  closed»-adferd, og skip-grunnen vises i `apply-review-issues`-utskriften.
- Ett ekstra Supabase-kall (`review_resolutions.list`) per kjøring med beslutninger; ubetydelig.
