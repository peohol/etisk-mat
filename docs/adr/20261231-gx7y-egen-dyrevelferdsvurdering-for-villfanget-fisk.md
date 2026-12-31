# ADR 20261231-gx7y: Egen dyrevelferdsvurdering for villfanget fisk

- Status: Akseptert
- Dato: 2026-12-31
- Bygger på: ADR 0034 (`welfare@1.0.0`), ADR 0035 (etisk veto), ADR 0136 (kildedyr), ADR 20261226-rch8 (storfe)

## Kontekst

Villfanget fisk hadde ingen egen vurdering og fikk standardverdien 20 fra den strenge fiskemodellen, mens
oppdrettslaks har tall og får 38. Villfisk så dermed verst ut uten grunnlag, og to ferdige retter ble holdt skjult
([#1013](https://github.com/peohol/etisk-mat/issues/1013)).

## Beslutning

1. Villfanget fisk får rubrikken `welfare-rubric-wild-fish@0.1.0` og kildedyret `villfisk`. Delskårene er foreslått
   av Kunnskap, vurdert uavhengig av en annen agent og godkjent av repo-eier 31.12.2026: fôring 50, miljø 60, helse
   45, atferd 65, slakt 15. Samlet 48,25, med sikkerhet 0,2. Grunnlaget står i
   [rubrikken](../scoring/welfare-rubric-wild-fish-0.1.0.md).
2. Fôring og helse er skjønn uten direkte kilde. Det er et godkjent unntak fra regelen om at manglende fisketall
   settes til 20. Fisk uten kildedyr følger fortsatt den regelen.
3. Et kritisk velferdsfunn (delskår under 20) vises som en merknad under skåren, i stedet for å holde retter med
   villfanget fisk tilbake. Repo-eiers godkjenning er den manuelle vurderingen ADR 0035 krever. Teksten er
   påstanden i beviset, så den må være skrevet for leseren. For andre dyr gjelder ADR 0035 uendret.
4. `oppdrettslaks` godtas bare for oppdrettet laks og ørret. `villfisk` avvises for skalldyr, bløtdyr, blandet sjømat
   og fisk som vanligvis er oppdrettet, med mindre navnet sier at den er villfanget (`welfareAnimalRejection`).
5. Stortingsmeldingen om dyrevelferd og Havforskningsinstituttets innspill til den er godkjent som kilder for
   dyrevelferd.

## Konsekvenser

- Hullet for lysing og torsk kan fylles i den vanlige flyten (`fill_gap` og uavhengig kontroll).
- Skåren vises som «Foreløpig». Vektene er ikke endret, så en hard avliving gir bare lite utslag i skåren; merknaden
  sier det tallet ikke viser.
- Får vi tall for tid til død eller fangstmåte, justeres rubrikken i en ny versjon.
