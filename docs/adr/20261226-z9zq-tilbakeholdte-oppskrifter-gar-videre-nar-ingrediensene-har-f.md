# ADR 20261226-z9zq: Tilbakeholdte oppskrifter går videre når ingrediensene har fått data

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0093/0098 (når en oppskrift holdes tilbake), ADR 0178 («ikke aktuelt»), ADR 0180 (nye
  ingredienser i agentkøen), ADR 20261226-gh79 (overføringen til køen)
- Endrer: ADR 0067 (en sammenslåing konsumeres ikke lenger)

## Kontekst

Alle fire oppskriftene i pilot B ([#607](https://github.com/peohol/etisk-mat/issues/607)) ble holdt tilbake
fordi ingredienser manglet næring. Agentene kan fylle hullene, men veien videre manglet:

1. Eneste vei tilbake var `fill-in --apply` med en mal fylt ut for hånd.
2. Næring godkjent som «ikke aktuelt» i databasen (vaniljeekstrakt) holdt fortsatt oppskriften tilbake.
3. Avgjørelsene om nye ingredienser ble bare tatt i bruk av `apply-reviews`, som ikke var en del av
   utførerens løype. Kommandoen pekte heller ikke om arbeidskopien stegene leser, og slettet avgjørelsen
   etterpå, så samme ingrediens ville kommet i køen på nytt.
4. `request_recipe_reruns` så ikke tilbakeholdte oppskrifter.

## Beslutning

1. **Én regel.** `isRecipeHeldBack` (`packages/domain/src/recipeHoldBack.ts`) avgjør om en oppskrift
   holdes tilbake. Bevissteget, `resume-held-back` og agent-API-et bruker den. Regelen er uendret.
2. **Avklart er ikke et hull.** Et område godkjent av kontrollen som «ikke aktuelt» holder ikke oppskriften
   tilbake og meldes ikke som mangel i pipelinen, som på nettsiden. Det endrer aldri tall eller dekning, og
   en avklaring alene gjør ikke at oppskriften kan skåres.
3. **`pnpm pipeline resume-held-back`** er et fast punkt i utførerens løype. Kommandoen tar i bruk
   avgjørelsene om nye ingredienser, måler hver tilbakeholdt oppskrift på nytt og flytter bare dem som
   ville sluppet gjennom, til `canonicalized`. Bevissteget sjekker igjen etterpå.
4. **En sammenslåing beholdes i databasen** og gjelder også neste gang samme navn dukker opp. En avvisning
   konsumeres fortsatt, for den peker ikke på noen erstatning.
5. **`request_recipe_reruns` tar med oppskrifter som har fått dataene sine** (`dataComplete`). Fram til
   kjøringen måler nettappen et sammenslått utkast på ingrediensen det ble slått sammen med, også i
   hulloversikten.

## Konsekvenser

- Ingen trenger å flytte en oppskrift eller fylle ut en mal for hånd etter at agentene har fylt hullene.
- Kan databasen ikke leses, stopper `resume-held-back` uten å flytte noe.
- Koordinatoren ber fortsatt om kjøringen etter en runde (én kjøring og én PR, ADR 0181).
