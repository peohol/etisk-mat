# ADR 0114: Fase 3 (del 4) – `incorporate_subrecipe`: sammensatt ingrediens → underoppskrift i innboksen

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3); ADR 0102/0103 (review-modell
  + apply-lag), ADR 0110 (RecipeSubmission/oppskrifts-innboks, Fase 1), ADR 0111 (`composite_ingredient`-
  deteksjon), ADR 0112/0113 (`edit_steps`/`enter_data`). CLAUDE.md-prinsipp 8 (aggreger fra underliggende
  data).

## Kontekst

`composite_ingredient` (ADR 0111) flagger en «ingrediens» som egentlig er en sammensatt rett/under-
oppskrift (eksakt tittelmatch mot kjente oppskrifter). Visjonens løsning er `incorporate_subrecipe`:
admin oppgir underoppskriftens tekst, og den skal håndteres som en egen rett – slik at skår til slutt
kan beregnes fra de underliggende ingrediensene (prinsipp 8), ikke som én svart boks.

## Beslutning

Effektuer `incorporate_subrecipe` deterministisk i apply-laget ved å ROUTE underoppskriften inn i den
EKSISTERENDE oppskrifts-innboksen (Fase 1, `RecipeSubmission` – «én innboks, Supabase som fasit»):

1. **Apply-lag** (`planReviewResolutions`): for et `composite_ingredient`-issue med en
   `incorporate_subrecipe`-resolusjon bygges et `NewRecipeSubmissionInput` fra `freeText` (under-
   oppskriftens rå tekst) med PROVENANCE i `note` (foreldreoppskriftens id + ingrediensnavn + issue-id).
   Lagt i `plan.subRecipeSubmissions`. Issuet markeres `resolved`.
2. **Apply-CLI**: bygger en validert `RecipeSubmission` (server-satt UUID + tidsstempel, status `inbox`)
   og oppretter den via en innboks-port (default `SupabaseRecipeSubmissionRepository`, injiserbar i test).
   Idempotent: issue-status-vakten (`resolved` ⇒ hoppes over ved re-kjøring) hindrer duplikat-innsendinger.
3. **Domene + UI**: `resolutionActionsForIssueKind("composite_ingredient")` tilbyr nå
   `incorporate_subrecipe` (primær); review-skjemaet har et «Flett inn underoppskrift»-felt (fritekst).

### Hva dette IKKE gjør (bevisst, senere arbeid)

Foreldreoppskriften ENDRES ikke i dette steget: linjen står som før, og selve INNFLETTINGEN av under-
oppskriftens beregnede skår i foreldreretten (prinsipp 8 – erstatt den sammensatte linjen med dens
underliggende ingredienser/skår) er dypere arbeid som forutsetter at underoppskriften er kjørt gjennom
pipelinen og skåret. Her løser vi ankomst-/routing-halvdelen: underoppskriften kommer inn i køen med
provenance, og advarselen kvitteres ut. Selve intaket av `recipe_submissions` gjennom pipelinen er òg en
egen, senere fase (ADR 0110).

## Konsekvenser

- Admin kan nå sende en sammensatt «ingrediens» videre som en egen oppskrift (med sporbar kobling til
  foreldreretten), i stedet for bare å avvise/kvittere ut funnet.
- Gjenbruker Fase 1-innboksen fullt ut; ingen ny tabell. Apply-CLI-et fikk en innboks-port (injiserbar).
  Nye tester (apply-engine + e2e CLI med innboks-port) + domene-handlingsliste.
- **Gjenstår (fase 3-rest):** `borrow_data` (lån næring fra lignende ingrediens), og den dype
  innfletting-aggregeringen (foreldrerett ← underoppskriftens skår).
