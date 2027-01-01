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
7. **Bestemt tilbehør er en linje, resten er `servedWith`.** Ber kilden om at retten serveres med ett bestemt tilbehør, og har
   vi en vedtatt standardporsjon for det (ADR 0184 pkt. 8 og 19), er det en linje og teller i næring, pris og skår. Det gjelder
   uansett om det står i ingredienslisten, fremgangsmåten eller notatene. Nevner kilden et alternativ («rice or couscous»),
   gjelder det første. Er tilbehøret bare tradisjon, et fritt valg, uten en bestemt vare («fresh fruit») eller vårt eget
   forslag, står det som «Passer med …» og teller bare i kontrollen. (Utfylt av
   [ADR 20270101-ws1v](20270101-ws1v-hele-maltider-tilbehor-teller-nar-maltider-sammenlignes-og-a.md): det teller også når hele måltider sammenlignes.)
8. **Leseren ser kildens tall når det er et annet enn appens** («Kilden oppgir 2 porsjoner»), og hva en hovedrett som ikke er
   et helt måltid, passer med.

## Konsekvenser

- En oppskrift publiseres og kan gjøres synlig bare når porsjonen er vurdert. Mangler vurderingen, eller kommer det et nytt
  avvik, lager kjøringen saken `unreviewed_portions`. En agent svarer med `set_portions`, og en annen kontrollerer. Saken
  åpnes når de andre problemene i oppskriften er avgjort, så alt tas i bruk i én ny kjøring.
- Koden avviser et annet antall enn kildens når kildens er innenfor. Er det utenfor, godtar
  den bare det nærmeste antallet som er innenfor. Repo-eier ga agentene lov til dette i alle nye oppskrifter 01.01.2027
  («Ja, fra nå av»). Finnes det ikke noe slikt antall, går de øvre
  grensene foran (punkt 3 i referansene), og kontrolløren vurderer begrunnelsen for avviket.
- De ni oppskriftene i filene som ikke er på nettstedet, må vurderes før de kan vises.
- `servingsNotInSource`, `servingsEstimateApproved` og `servingsRange` brukes fortsatt. Oppryddingen er #1034.
- `pnpm pipeline set-portions` legger vurderinger inn på oppskrifter som alt er importert. Et nytt antall er en ny versjon av
  oppskriften, som redaktøren må vise på nettstedet (ADR 0172).
- Leses kilden på nytt og sier det samme om porsjonene, gjelder vurderingen fortsatt. Sier den noe annet, gjelder kildens
  antall til porsjonene er vurdert på nytt.
- Endres en mengde eller en næringsverdi, regnes kontrollen på nytt av seg selv, for ingen av tallene lagres.
