# ADR 0134: Ekstraksjon forkaster ikke-oppskrifter rent (nødutgang honoreres)

- Status: Akseptert
- Dato: 2026-06-30
- Relatert: ADR 0052 (10-stegs pipeline), ADR 0053 (Claude Code Routine-kjøring),
  `docs/runbooks/routine-oppskriftsimport.md`, PR #381 (første reelle agent-kjøring)

## Kontekst

Den første reelle agent-kjøringen (Routine, PR #381) behandlet en innboks-side fra Wikibooks
(`Cookbook:Hummus`) som IKKE er en oppskrift, men en oppslagsside om hummus som ingrediens – uten
ingrediensliste med mengder og uten fremgangsmåte. Ekstraksjons-prompten (`recipe-extraction`)
instruerer agenten eksplisitt:

> Finnes det ikke en komplett oppskrift i innholdet (både ingredienser og trinn), svar med
> JSON-objektet `{"error": "ingen komplett oppskrift funnet"}` i stedet.

Agenten gjorde nøyaktig dette. Men pipelinen honorerte ikke nødutgangen: `extractRecipe` validerer
svaret strengt mot `ExtractedRecipe`-skjemaet, og et `{"error": ...}`-objekt feiler som «mangler
tittel/ingredienslinjer/trinn/…». `runExtractStep` tolket det som en valideringsfeil og STOPPET
kandidaten i status `prefiltered` (samme status, med `lastError`). Resultatet: tre nytteløse forsøk
og en kandidat som sitter fast for alltid, i stedet for et rent, terminalt utfall.

Prompten lover altså en oppførsel koden ikke leverer. Enhver ikke-oppskrift-side ville satt seg fast
på samme måte – et hinder for å teste agent-løypa videre.

## Beslutning

**Ekstraksjonssteget skiller «dette er ikke en oppskrift» fra «svaret validerte ikke», og forkaster
ikke-oppskrifter rent.**

- Domenet får et `strict` nødutgang-skjema `ExtractionNoRecipeResponse` (`{ error: string }`) og en
  ren, ikke-kastende tolker `noRecipeFoundReason(rawText)`. To vakter, begge i «trygg retning» (et
  tvilstilfelle stopper for nytt forsøk, det forkastes ikke):
  - `strict` gjør at et DELVIS oppskrifts-svar (f.eks. `{error, title}`) IKKE feiltolkes som nødutgang.
  - meldingen MÅ være den dokumenterte nødutgangen (`NO_RECIPE_FOUND_MESSAGE`, tolerant for
    whitespace/store bokstaver). Et URELATERT modell-/verktøyfeil-svar (f.eks.
    `{"error": "kunne ikke lese siden"}`) blir derfor IKKE en terminal `not_a_recipe`-forkastning, men
    en ordinær valideringsfeil (Codex P2).
- `extractRecipe` fanger den rå svarteksten (uten å endre den) og returnerer `noRecipe: { message }`
  når teksten er en gyldig nødutgang. Settes aldri sammen med `data`.
- `runExtractStep` arkiverer da kandidaten i forkastningsarkivet (`RejectedCandidate`, ny grunn
  `not_a_recipe`) og flytter den til `rejected` – samme mønster som dedup-forkastning. Fingeravtrykket
  i arkivet hindrer at samme side tas inn på nytt.
- Statusmaskinen får en ny lovlig overgang `prefiltered → rejected` (ekstraksjonssteget kjører på en
  `prefiltered` kandidat).
- CLI-en (`submit --step extract`) melder forkastningen som et FORVENTET, vellykket utfall (`ok`),
  ikke en feil å rette og forsøke på nytt – så Routinen går rolig videre.

## Konsekvenser

- Ikke-oppskrift-sider termineres rent med en sporbar begrunnelse, i stedet for å låse seg.
- Agent-løypa kan testes videre uten at første ikke-oppskrift kveler kjøringen.
- Forkastningsarkivet får et nytt, presist `reason` (`not_a_recipe`) ved siden av duplikatgrunnene.
- Ingen endring for gyldige oppskrifter eller for ekte valideringsfeil (de stopper som før for nytt
  forsøk).
