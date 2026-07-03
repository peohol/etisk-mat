# ADR 0163: Oppskrifter der alle mengder er uspesifiserte – rute til vurdering, ikke datautfylling

- Status: Vedtatt (retningsvalg). Strakstiltak gjennomført her; hovedimplementasjonen (alternativ 3)
  er nå gjennomført og dokumentert i ADR 0164.
- Dato: 2026-07-03
- Bakgrunn: Fase A-funn #3 («Stekt ris», skjerpet av Codex på PR #457); ADR 0093/0095/0098 (gate og
  fill-in), ADR 0160 (vurderingssiden).

## Kontekst

Noen kildeoppskrifter er «komponer selv»-/teknikk-maler der ALLE ingredienslinjene mangler mengde
(«etter smak», stor valgfri seksjon – Stekt ris hadde 13 slike). I dag skjer dette:

1. Levedyktighets-gaten (`assessIngredientReadiness`, ADR 0093) unntar uspesifiserte linjer helt,
   så retten får `viable: false` med TOM arbeidsliste (`gaps: []`) og parkeres som
   `blocked_on_ingredients` – datautfyllings-køen.
2. Utveien gaten anbefaler (`pnpm pipeline fill-in`) bygger mala fra `gaps` – og skriver en TOM
   mal. `--apply` kan uansett aldri røre uspesifiserte linjer (bevisst vern). Blindvei.
3. Ingen flate kan avvise kandidaten: `blocked_on_ingredients → rejected` er en lovlig overgang i
   statusmaskinen, men verken CLI-en eller admin-UI-et driver den.

Problemet er strukturelt: `blocked_on_ingredients` er en DATAUTFYLLINGS-kø (mangler masse/næring/
miljø for konkrete linjer), men en 100 %-uspesifisert oppskrift har et INNHOLDS-problem (mengdene
finnes ikke i kilden). Innholdsproblemer hører hjemme i review-løypa, som allerede har nøyaktig
riktig verktøy: `ill_defined_quantity`-blockere med `set_quantity`-/`remove`-/`dismiss`-løsninger,
ett-klikks-skjemaer på den redesignede vurderingssiden (ADR 0160), og forkast-knappen.

## Vurderte alternativer

1. **Avvis maler tidligere (ekstraksjon/standardisering):** en heuristikk («stor andel linjer uten
   mengde → mal, ikke publiserbar») kunne stoppe dem før pipelinen bruker ressurser. MOT: lossy –
   admin mister muligheten til å redde retten ved å sette mengder (Caprese-salat hadde nesten bare
   uspesifiserte linjer og ble reddet i review); terskelvalg gir falske positive.
2. **Lær fill-in å fylle uspesifiserte linjer:** utvider mala med displayQuantity/-Unit per
   uspesifisert linje. MOT: dupliserer `set_quantity`-mekanismen (domenet har den allerede, med
   preview, audit og requeue) i et JSON-fil-grensesnitt, og JSON-redigering strider mot
   admin-UX-prinsippet (CLAUDE.md); fill-in er ment for DATAHULL, ikke innholdsredigering.
3. **Rut til vurdering (ANBEFALT):** når gaten ser `viable: false` og NULL substansielle linjer
   (alle uspesifiserte/garnityr), skal kandidaten IKKE parkeres i datautfyllings-køen, men gå til
   `needs_review` med de deterministiske formbaserte blockerne (`detectRecipeShapeReviewIssues`
   flagger allerede hver uspesifisert linje som `ill_defined_quantity`). Admin løser dem med
   `set_quantity` (eller forkaster) i vurderingsflaten; requeue kjører bevis → skåring på nytt.

## Anbefalt retning (alternativ 3) – implementasjonsskisse (egen PR)

- I `runGatherEvidenceStep`: når `!viable && substantialLines === 0 && unspecifiedLines > 0`,
  avansér `canonicalized → … → needs_review`-sporet i stedet for `blocked_on_ingredients`.
  Statusmaskinen må få en eksplisitt vei (i dag går `needs_review` via `reviewed`); alternativt
  kjøres de deterministiske review-deteksjonene direkte og kandidaten settes `needs_review` med
  issue-artefaktet, uten skårer (vurderingssiden re-beregner deterministisk fra fil + resolusjoner,
  ADR 0160, og tåler manglende skår).
- `set_quantity`-resolusjoner + requeue (`apply-review-issues`) tar retten gjennom bevis/skåring
  som normalt. Forkast skjer med den vanlige forkast-knappen.
- Publiserings-guarden (ADR 0161) og gaten for tomme ingredienssider (ADR 0098) er uendret.

Dette er en statusmaskin-/gate-endring med følgekonsekvenser (review-steget forventer i dag skårer,
issue-id-determinismen må bevares ved re-kjøring) – derfor egen, fokusert PR.

## Strakstiltak (gjennomført i denne PR-en)

- `assessIngredientReadiness` teller nå `substantialLines`/`unspecifiedLines`.
- `describeHeldBack` gir mal-tilfellet en egen, ærlig forklaring («mal uten mengder» – fill-in kan
  ikke løse den) i stedet for den generiske «for lite data»-meldingen med tom mangelliste.
- `fill-in --candidate <id>` nekter å skrive en TOM utfyllingsmal og forklarer hvorfor, i stedet
  for å sende admin inn i blindveien.

## Konsekvenser

- Blindveien er borte i dag (ærlig forklaring), og retningen for den ekte løsningen er avklart.
- Ingen adferdsendring for oppskrifter med minst én substansiell linje.
