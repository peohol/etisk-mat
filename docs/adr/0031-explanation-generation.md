# ADR 0031: Forklarings-agent og run-typen `explanation_generation`

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: ADR 0030 (frakoblet agent-kjøringslag), publiserings-gaten
  (`packages/domain/src/publicationGate.ts`), ADR 0027 (presedens for å utvide
  `ProvenanceRunType` med tilhørende migrasjon), CLAUDE.md (norsk bokmål, provenance, validering)

## Kontekst

Publiserings-gaten (`evaluatePublication`) krever at både en **kort forklaring i klart språk** og en
**teknisk forklaring** finnes før noe publiseres – «hvert objekt skal ha en forklaring, ikke bare et
tall». Det fantes imidlertid ingen agent som produserer disse forklaringene, ikke noe domeneskjema
for dem, og ingen passende `ProvenanceRunType` å spore genereringen under.

## Beslutning

1. **Domeneskjema `Explanation`** (`packages/domain`): `subjectType` (ingrediens/oppskrift),
   `shortText` (klart språk), `technicalText` (kilder/delskårer/usikkerhet) og `caveats[]`
   (forbehold). Begge tekstene er påkrevd – det speiler publiserings-gatens krav.
2. **Ny run-type `explanation_generation`** i `ProvenanceRunType`, med additiv migrasjon som utvider
   CHECK-constrainten på `provenance_runs.run_type` (samme mønster som ADR 0027/`source_import`:
   drop + add, `not valid` for idempotens). `supabase/test/verify.sql` verifiserer at typen finnes.
3. **Steg-typen gjenbruker `translation`.** Forklaringen «oversetter» et teknisk vurderingsgrunnlag
   til klartekst. En egen steg-type ville krevd enda en CHECK-endring uten å gi mer informasjon enn
   run-typen allerede gir; run-typen er den primære klassifikatoren.
4. **Frakoblet workflow `generateExplanation(input, client)`** i `apps/worker` på ADR 0030-mønsteret:
   prompt (`explanation-generation@0.1.0`) → `runAgent` med injisert `ModelClient` → valider mot
   `Explanation` → `ProvenanceRun`. Ingen nettverkskall, ingenting lagres.
5. **Agenten gjør ingen nye vurderinger.** Prompten forbyr eksplisitt å hente nye kilder, endre tall
   eller legge til påstander – den formidler kun et foreliggende grunnlag, inkludert usikkerhet.

## Konsekvenser

- Hele kjeden frem til publisering kan nå komponeres frakoblet: vurderingsgrunnlag → forklaringer →
  skeptiker → publiserings-gate.
- Migrasjonen er additiv og endrer ingen eksisterende rader eller tabeller.
- Forklaringene valideres som all annen agent-output før lagring; uten gyldige `shortText` og
  `technicalText` blir kjøringen `needs_review`, og publiserings-gaten holder innholdet tilbake.

## Alternativer vurdert

- **Gjenbruke en eksisterende run-type** (f.eks. `evidence_review`): avvist – upresist, og
  forklaringsgenerering er en egen, sporbar aktivitet med egen prompt-versjon.
- **Egen steg-type `explanation`:** avvist i denne omgangen – ville krevd nok en CHECK-endring uten
  informasjonsgevinst utover run-typen (kan revurderes hvis steg-nivå-analyse trenger det).
