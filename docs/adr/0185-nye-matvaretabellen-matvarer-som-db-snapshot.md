# ADR 0185: Nye Matvaretabellen-matvarer som versjonerte rader i databasen

- **Status:** Vedtatt
- **Dato:** 2026-12-10
- **Kontekst:** ADR 0177 pkt. 1 (kildedata som uforanderlige versjonerte rader i DB), ADR 0073/0076
  (Matvaretabellen-innhenting), ADR 0130/0131 (datalån), ADR 0179 (prisrader)

## Kontekst

Et næringshull kunne til nå bare fylles ved å låne næringen fra en korpus-ingrediens (datalån). Når
ingen korpus-ingrediens passer, som for mozzarella i caprese, sto hullet åpent. Den eksisterende
innhentingen (`pnpm acquire`, `acquire-gaps`) skriver til fixturer i repoet og krever en PR, og
skymiljøet der agentene arbeider, når ikke Matvaretabellen direkte. Nettappen når API-et.

## Beslutning

1. **Lagring.** Tabellen `ingredient_nutrition_snapshots` (migrasjon 20261210040000) har én rad per
   henting. Raden inneholder den validerte rådataen (`SnapshotRow`: næring, porsjoner, hentetidspunkt og
   innholds-hash), kildekodenes beskrivelser, matvarekoden og hvem som hentet den og hvorfor. Raden endres
   aldri og kan ikke slettes. Den kan bare trekkes tilbake én gang. Viewet
   `ingredient_nutrition_snapshots_current` gir gjeldende rad per ingrediens. Bare service_role leser og
   skriver. Samme regler som for prisrader (ADR 0179), med felles lagringsadapter
   (`createSupabaseVersionedSnapshotStore`).
2. **Agentflyten.** `nutrition_candidates` søker i Matvaretabellens live katalog med samme rangering som
   innhentingen (`rankFoodMatches`). Et treff som alt finnes i korpuset, får `lenderId`, og da lånes
   næringen. Ellers fyller agenten hullet med `fill_gap` og lookupKey `mvt:<matvarekode>`. Koden henter
   matvaren på nytt, bygger raden med `buildAcquiredRow`, krever beskrivelse for hver kildekode og
   lagrer. Agenten oppgir aldri tall (prinsipp 9). Uavhengig kontroll følger som for andre fyllinger, og
   en underkjenning trekker raden tilbake bare når den fortsatt er agentens.
3. **Lesing.** Næringsbevisene bygges av koden fra rådataen med nøyaktig samme mapping som korpuset
   (`mapRowWithSelection`), med egne id-er per rad. Gjeldende rader legges inn i datalån-utvidelsen
   (`loadActiveBorrowExpansion`). Dermed bruker ingredienssiden, hull-oversikten og oppskriftsskåringen
   dem uten egne veier. Et redaktørlån for samme ingrediens går foran. En rad som ikke validerer ved
   lesing, teller ikke.
4. **Avgrensning.** Pipelinen (worker) leser ikke radene, slik den heller ikke leser DB-lån. Redaktøren
   kan ennå ikke fjerne en hentet rad fra ingredienssiden. Begge står i TODO.
5. **Rader som bare gir vekt (tillegg 2026-12-26, #723).** Kolonnen `used_for` sier hva raden brukes til:
   `nutrition` (standard), `volume_weight`, `piece_weight` eller `slice_weight` (#922). Viewet gir én gjeldende rad per
   ingrediens og bruk. En vektrad er alltid merket som stedfortreder, gir aldri næring eller spiselig
   andel, og brukes bare når ingrediensen mangler vekten. Nettsiden og pipelinen leser radene med samme
   rekkefølge. Når og hvordan vekt kan lånes, står i ADR 0184 pkt. 15.

6. **Rader fra USDA (tillegg 2026-12-29, #941).** Mangler Matvaretabellen matvaren, kan raden være fra USDA
   FoodData Central, se [ADR 20261229-364k](20261229-364k-naering-fra-usda-nar-matvaretabellen-mangler-matvaren.md).

## Konsekvenser

- Næringshull for matvarer utenfor korpuset kan fylles uten PR, med full sporbarhet til matvarekode,
  kildekoder og hentetidspunkt.
- Korpuset i repoet er fortsatt grunnlaget. Nye rader kommer i tillegg og kan senere flyttes inn i
  korpuset ved en vanlig innhenting.
