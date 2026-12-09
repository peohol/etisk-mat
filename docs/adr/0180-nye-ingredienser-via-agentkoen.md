# ADR 0180: Nye ingredienser via agentkøen (adminavvikling trinn B)

- Status: Akseptert
- Dato: 2026-12-09
- Relaterte: ADR 0177 (agent-API og agentkø), ADR 0062/0066/0067 (review av ingrediensutkast og
  realisering), ADR 0025 (deterministisk fil-id → UUID), [moderniseringsplanen](../plans/modernisering-2026-12.md)
  trinn B, [runbook](../runbooks/agent-api.md#nye-ingredienser-trinn-b).

## Kontekst

Pipelinen foreslår nye ingredienser som utkast (status `draft`) når en oppskriftslinje ikke passer en
eksisterende ingrediens. I dag avgjør en redaktør dem i `/admin/ingredients` (godkjenn som ny, slå
sammen, avvis). Beslutningen lagres i `ingredient_review_decisions`, og `pnpm apply-reviews` realiserer
den i fil-køen. Moderniseringsplanen (trinn B) skal flytte dette til agentkøen med deterministisk dedup,
slik at duplikater ikke oppstår og redaktøren slipper køen.

## Beslutning

1. **Oppgaven.** Koordinatoren legger utkast uten beslutning inn som `review_ingredient`-oppgaver
   (`enqueue_new_ingredient_tasks`). Et utkast er «uten beslutning» når det har status `draft`, ikke er
   i Matvaretabellen-korpuset og ikke har en rad i `ingredient_review_decisions`.
2. **Tre valg.** Agenten søker (`new_ingredient_candidates`, `search`) og avgjør med
   `decide_new_ingredient`: `merge` (samme ingrediens som et mål), `alias` (samme som et mål, og navnet
   skal huskes som alias) eller `create_new`. Agenten skal ikke avvise; er utkastet ikke en ekte
   ingrediens eller usikkert, gir den fra seg oppgaven som `blocked`, og den havner i avklaringskøen.
3. **Deterministisk dedup i kode** (`packages/agent-api/src/ingredientDedup.ts`). Navn, slug og aliaser
   normaliseres (små bokstaver, æ/ø/å translitterert, aksenter og tegnsetting fjernet). To navn er
   «samme navn» når de har de samme ordene i vilkårlig rekkefølge, eller de samme ordene skrevet sammen
   eller delt. Reglene:
   - `create_new` avvises når navnet er samme navn som en eksisterende ingrediens (navn, slug eller
     alias) eller som et annet forslag som venter på kontroll.
   - Mål for `merge`/`alias` må være i korpuset eller et utkast godkjent som nytt, aldri et utkast som
     venter.
   - Et alias avvises når det allerede er et kjent navn for målet (da er det `merge`) eller tilhører en
     annen ingrediens. En unik indeks på `lower(alias), locale` er sperren i databasen.
   Nære treff (stavefeil, sammensatte ord, ord som inngår i et lengre navn) vises rangert for agenten og
   kontrolløren, men stopper ingenting alene: om «rødløk» er egen ingrediens eller «løk» er en faglig
   vurdering.
4. **Ingenting lagres før uavhengig kontroll.** Valget legges i en `quality_check` (`subjectDetail`
   `new_ingredient`, `payload.reviewWith = review_new_ingredient`). Kontrolløren godkjenner eller
   underkjenner med `review_new_ingredient`. Godkjenning kjører dedup-reglene på nytt mot dagens
   tilstand og skriver beslutningen til `ingredient_review_decisions` med samme fil-id som admin og
   fil-køen bruker (bare som ny rad; en redaktørbeslutning overskrives aldri), deretter aliaset.
   Underkjenning legger utkastet tilbake i køen med begrunnelsen, eller i avklaringskøen med `block`.
5. **Samme realisering som før.** `apply-reviews` realiserer beslutningene uendret, men godtar nå også
   et utkast godkjent som nytt som mål for sammenslåing.
6. `/admin/ingredients` røres ikke før piloten er verifisert (ingen duplikater, usikre tilfeller i
   avklaringskøen). Beslutninger agentene lagrer, vises der som vanlig under «Ferdig vurdert».

## Konsekvenser

- Duplikater stoppes av kode, ikke av agentens skjønn; skjønnet brukes bare der reglene ikke kan avgjøre.
- Aliaser lagres i databasen (`ingredient_aliases`) og brukes av agentenes søk. Fil-pipelinens egen
  kanonisering bruker dem ikke; den avvikles med Routinen.
- Avvisning av utkast som ikke er ingredienser skjer fortsatt i admin eller via avklaringskøen.
