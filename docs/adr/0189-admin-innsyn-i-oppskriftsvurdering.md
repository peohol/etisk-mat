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

1. **«Godkjenn for publisering» og «Overstyr og publiser likevel» fjernes.** En oppskrift publiseres
   bare når en ny kjøring består gaten (ADR 0187 pkt. 1). Server-handlingen avviser `approved`
   (`approval_retired`), så et gammelt skjema kan ikke godkjenne.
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

- Redaktøren kan ikke lenger publisere en oppskrift med uløste røde kort. Mener redaktøren at et kort er
  feil, løses kortet (trinn C) eller tas opp som spørsmål.
- ADR 0148 (overstyring) er dermed avviklet for oppskrifter.
