# ADR 0189: Admin får innsyn i oppskriftsvurderingen i stedet for «Godkjenn» (trinn D, avslutning)

- Status: Akseptert
- Dato: 2026-12-10
- Relaterte: ADR 0082 (oppskrifts-review), ADR 0148 (overstyring av blokkere), ADR 0149
  (publiseringsforhåndsvisning), ADR 0187 (agentkontroll av oppskrifter til vurdering),
  [moderniseringsplanen](../plans/modernisering-2026-12.md) trinn D.

## Kontekst

ADR 0187 pkt. 7 sa at redaktørens «Godkjenn»/«Avvis» på `/admin/pipeline/[id]` skulle erstattes av
innsyn etter en verifisert pilot. Piloten er gjennomført 2026-12-10: Stekt ris ble foreslått forkastet
(kilden oppgir ingen mengder), godkjent av en uavhengig kontrollør og forkastet av én samlet kjøring
(PR #576).

## Beslutning

1. **Vanlig «Godkjenn for publisering» fjernes; menneskelig overstyring består (ADR 0148).** Gaten
   publiserer selv alt uten blokkere, så en godkjenning av en oppskrift til vurdering er alltid en
   overstyring. Flere av gatens blokkere kan ikke løses i trinn C (skeptikerens «fail» og
   publiseringsblokkere, confidence under terskelen, manglende forklaring), så uten overstyring ville
   slike oppskrifter bare kunne forkastes. Redaktøren har derfor fortsatt «Overstyr og publiser likevel»,
   sammenfoldet under vurderingen. Serveren godtar `approved` bare med eksplisitt `overrideBlockers=1`
   (ellers `approval_retired`, `checkRecipeDecision`), og overstyringen føres i notatet. Agentene kan
   aldri godkjenne: `review_recipe_decision` lagrer bare forkasting (ADR 0187 pkt. 1).
2. **Redaktøren beholder «Forkast» og «Angre beslutning».** Det er den menneskelige overstyringen,
   som i trinn A (redaktøren kan fjerne automatiske verdier). Angre gjelder også agentkontrollens
   forkasting, før neste kjøring tar den i bruk.
3. **Innsyn.** En forkasting fra agentkontrollen vises med grunn, begrunnelse og den uavhengige
   kontrollens vurdering hver for seg (`parseAgentRejectionNotes`, motsatt av `agentRejectionNotes`).
4. **Klarspråk.** Oversikten og listen sier at oppskriftene publiseres av seg selv og at redaktøren
   ikke trenger å gjøre noe.
5. **Eldre godkjenninger** i `recipe_review_decisions` tas fortsatt i bruk av `apply-recipe-reviews`;
   ingen data endres. Ingen migrasjon.

## Konsekvenser

- I vanlig flyt trenger redaktøren ikke gjøre noe: gaten publiserer, og agentkontrollen forkaster.
- Overstyring er et bevisst, sporbart menneskelig valg, ikke et steg i køen. ADR 0148 består for det.
