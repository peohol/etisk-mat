# ADR 20270101-h4x4: Standardporsjoner ved siden av kildens antall

- Status: Akseptert (repo-eier svarte «Ja, bygg hele modellen» på kort i prosjektet Dev 31.12.2026 kl. 22:50 UTC)
- Dato: 2027-01-01
- Bygger på: [porsjonsutredningen](../plans/porsjonssystem/README.md), ADR 20261231-d6v7 (USDA som reserve for vekt) og
  regelen om porsjoner fra kilden (#674)

## Kontekst

Alle tall per porsjon regnes fra kildens antall. Kildene mener ulike ting med en porsjon: to porsjoner spagetti med laks gir
1300 kcal hver, og ris med svarte bønner 157. Da kan verken pris, næring eller menyer sammenlignes. Utredningen prøvde fem
modeller på de 38 rettene på nettstedet. Den valgte beholder kildens antall når porsjonen er rimelig, og velger ellers det
nærmeste hele antallet som er det. 28 av 38 retter beholder antallet.

## Beslutning

1. **`servings` er appens standardporsjoner.** Det er fortsatt ett tall, så ingen beregning kan bruke feil felt. Kildens
   ord, antall, intervall og enheter («12–14 pannekaker») står i `portions.source` og endres aldri av en vurdering.
2. **Feltet `portions` på oppskriften** har også vurderingen (`review`), hvilke måltider en hovedrett er et helt måltid til
   (`completeFor`), og hva den spises med (`servedWith`).
3. **Referansene er versjonert** ([portion-reference@1.0.0](../scoring/portion-reference-1.0.0.md)) og står ett sted,
   `packages/domain/src/portionReference.ts`. Bare repo-eier endrer dem. De er sammenligningsgrunnlag, ikke kostråd.
4. **Én kontroll, `portionProblems`,** for registrering, agentkø, admin og publisering. Den skiller mellom det som må avgjøres,
   og det noen bare bør se på. Et avvik godtas ved navn, så et nytt avvik gir en ny vurdering.
5. **Koden regner, mennesker og agenter vurderer.** Energien kommer fra appens egen beregning og Matvaretabellen. Ferdig vekt
   er et anslag som bare brukes i kontrollen, aldri i næring, pris eller skår.
6. **Lagres i oppskriftsfila, som kategoriene.** Nettstedet leser `portions` fra den genererte referansefila, så det trengs
   ingen migrasjon. Vurderingen beholdes når oppskriften standardiseres på nytt, og gjelder bare antallet den er gjort for.

## Konsekvenser

- Kontrollen melder bare fra til alle rettene er vurdert (steg 3). Den stopper publisering først i steg 5.
- `servingsNotInSource`, `servingsEstimateApproved` og `servingsRange` brukes fortsatt, og fjernes i steg 5.
- `pnpm pipeline set-portions` legger vurderinger inn på oppskrifter som alt er importert.
- Endres en mengde eller en næringsverdi, regnes kontrollen på nytt av seg selv, for ingen av tallene lagres.
