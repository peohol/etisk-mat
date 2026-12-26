# ADR 20261226-14sp: Admin uten spørsmålskort, innebakte forslag og hull-hint

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0177 (agent-API), 0181 (spørsmål på oppskrifter), 0182 (spørsmål til repo-eier),
  0187/0189 (vurdering og innsyn), 0190 (datahull uten admin) og 0192 (utføreren)
- Erstatter: ADR 0147 og 0176, beslutningskortene i ADR 0160 og byttealternativ-delen av ADR 0140

## Kontekst

Agentkøen med uavhengig kontroll løser nå problemene i oppskriftene (pilot av trinn C 9.–10. desember)
og fyller datahull. Admin hadde fortsatt tre flater for de samme beslutningene: spørsmålskort på
oppskriftskandidater, forslag bakt inn i webappen som `*.generated.json`, og hint om datahull i
`ingredient_gap_hints`. Tre veier til samme beslutning gir tre sett regler, og forslagsfilene ble
utdatert med en gang de var laget. Knappene som fylte dem, var alt fjernet.

## Beslutning

1. **Oppskriftskandidaten viser problemene, den spør ikke.** `/admin/pipeline/[id]` lister hva som er
   løst, hva som må løses og hva systemet bestemte. Det repo-eier må avgjøre, står bare på «Spørsmål
   til deg». Forkasting, overstyrt publisering og «Gjør synlig» består (ADR 0189).
2. **Innebakte forslag er fjernet** med filer, bygge-script og godkjenningsflate. Byttealternativer
   legges inn på oppskriftssiden.
3. **Hull-hint er fjernet** fra kode og agent-API. Tabellen `ingredient_gap_hints` og funksjonene i
   databasen står urørt, fordi sletting av data ikke trengs for oppryddingen.
4. **En fjernet verdi går inn i køen.** Fjerner redaktøren en automatisk verdi, legges hullet ut på nytt
   som `fill_gap` hvis agenter kan fylle det. `payload.rejected` har valget som ble fjernet og eventuelt
   redaktørens kommentar, på samme form som når kontrolløren underkjenner. Før ble kommentaren et hint.
5. **`/admin/ingredients` og «Send til ny kjøring» består** til nye ingredienser og utføreren er
   prøvd på reelle oppskrifter (pilot B og E, #607). *Begge er prøvd og fjernet 2026-12-26 (ADR 0180 og
   0188). Nye ingredienser avgjøres i agentkøen, og nye kjøringer bestilles med `request_recipe_reruns`.*

## Konsekvenser

- Beslutninger om oppskriftsproblemer tas ett sted, med samme regel og kontroll hver gang.
- Et ærlig klimahull (ADR 0074) kan ikke lenger åpnes av en redaktørkommentar, bare av en avgjort regel
  med `fill_environment_hole` (ADR 0184). Fyller en redaktør hullet selv, skjer det på ingredienssiden.
- Agentsvarene fra den gamle «fyll hull»-løypa i `data/pipeline/agent/gap-fill/` beholdes som historikk.
