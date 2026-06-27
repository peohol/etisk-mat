# ADR 0116: Fase 3 (intak) – `recipe_submissions` inn i fil-pipelinen

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 1 + 3); ADR 0110 (admin
  «Ny oppskrift» → `recipe_submissions`), ADR 0051 (kildepolicy-gaten for oppskrifts-import), ADR 0053
  (fil-håndtrykket / Routine-pipelinen), ADR 0114 (`incorporate_subrecipe` skriver også til
  `recipe_submissions`). CLAUDE.md-prinsipp 1 (kilde/provenance), 2 (ingen fri crawling).

## Kontekst

Fase 1 (ADR 0110) lot admin lime inn/skrive en oppskrift på admin-flaten; innsendingen lagres som en
rad i `recipe_submissions` (status `inbox`) – «Supabase som fasit, filer/innboks som inntak». Men det
fantes ingen bro fra denne innboksen til selve import-pipelinen (ADR 0053), som leser råkilder fra
fil-innboksen `data/pipeline/inbox/*.json` (`INBOX_ITEM_SCHEMA`). Admin-innsendinger ble dermed liggende
ubehandlet. Det samme gjelder underoppskriftene `incorporate_subrecipe` (ADR 0114) skriver til samme
tabell.

Utfordringen er kildepolicy-gaten (ADR 0051): `pipeline start` avviser enhver kilde som ikke er
`approved` + `allowedUse: full` + godkjent for `recipe` + tillater `manual` henting, OG hvis kandidatens
URL ikke ligger på registeroppføringens domene. En admin-innsending har ingen ekte kilde-URL.

## Beslutning

1. **Dedikert kilde `src-admin-manual-entry`** (`packages/sources`): `manual_entry`, `approved`, `full`,
   `allowedForDimensions: ["recipe"]`, `retrievalMethodsAllowed: ["manual"]`, `url`
   `https://www.etiskmat.no/admin`. Samme menneskelige godkjenningsgrunnlag som `src-etisk-mat-egne-
   oppskrifter`, men en egen oppføring så provenance skiller admin-innsendte oppskrifter fra repo-eiers
   håndkuraterte. Får også en `SourceAssessment` (invarianten «én vurdering per kilde»).
2. **Intak-kommando `pipeline intake-submissions`** (`intakeSubmissionsCli.ts`): leser
   `recipe_submissions`-rader med status `inbox` via en injiserbar `RecipeSubmissionsIntakePort`
   (`list` + `setStatus`; default Supabase service-role), skriver ett fil-innboks-element per innsending
   (`data/pipeline/inbox/submission-<id>.json`, validert mot `INBOX_ITEM_SCHEMA`), og flytter raden til
   `queued` så den ikke tas inn på nytt.
3. **Synket, on-domain kilde-URL** `https://www.etiskmat.no/admin/innsendinger/<id>`. Verten
   (`etiskmat.no`) er lik registeroppføringens, så den UENDREDE policy-gaten passerer – **ingen
   policy-unntak**. Råteksten (`rawText`) blir `rawSourceContent`; pipelinen tolker den som ellers
   (ekstraksjon/standardisering/bevis). Ingen LLM-tolkning skjer i intaket.
4. **Provenans-vern mot hvitvasking** (prinsipp 2): bærer en innsending en EKSTERN kilde-URL (en
   tredjepartskilde, ikke på `etiskmat.no`), er den ikke et manuelt originalbidrag. Da hoppes den OVER
   (raden står `inbox`, advarsel løftes) i stedet for å importeres under den godkjente manuelle kilden –
   ellers ville en ekstern kilde sluppet forbi crawle-policy-gaten (ADR 0051). Admin må enten fjerne
   URL-en (hvis det faktisk er eget bidrag) eller få den eksterne kilden godkjent på vanlig vis.

## Konsekvenser

- Admin «Ny oppskrift» (Fase 1) når nå pipelinen ende-til-ende: innsending → `intake-submissions` →
  `pipeline start`/`run` → de versjonerte stegene → publiseringsgate. Underoppskrifter fra
  `incorporate_subrecipe` (ADR 0114) tas inn på nøyaktig samme vei.
- **Idempotent:** fil-elementets navn er deterministisk per innsending (`submission-<id>.json`), og
  prefilteret (ADR 0053) deduperer på kildens fingeravtrykk (synket URL er deterministisk per id), så
  selv om `setStatus` feiler etter at fila er skrevet, gir en ny intak ikke en duplikatkandidat. Feilet
  status-flytting løftes som advarsel.
- Provenance bevares: kandidatens kilde er `src-admin-manual-entry` med en sporbar `sourceUrl` tilbake
  til admin-innsendingen. Ingen fri crawling (prinsipp 2) – manuell registrering fra en godkjent kilde.
- **Gjenstår (dypt):** den dype underoppskrift-aggregeringen (foreldrerett ← underoppskriftens skår,
  ADR 0114) og `choose_match` for usikre ingrediens-matcher. Selve Supabase-oppkoblingen for intaket i
  drift krever fortsatt `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (samme manuelle oppkobling som de
  øvrige apply-stegene).
