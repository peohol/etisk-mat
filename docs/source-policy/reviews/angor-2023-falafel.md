# Kildevurdering og beslutning: Angor 2023 – oljeopptak i frityrstekt falafel (`density`)

> **Beslutningsprotokoll.** Angor (2023) er **menneskelig godkjent** som kilde for olje til frityr i
> falafel (`approved` + `full`, `allowedForDimensions: ["density"]`). Tallet transkriberes manuelt med
> presis sitering. Ingen scraping og ingen API.

## Beslutning (protokoll)

- **Dato:** 2026-12-10
- **Beslutningstaker:** repo-eier, på beslutningskortet «Hvilken kilde skal brukes for oljen falafel
  tar opp i frityren?» (valgt: «Falafel-studien (Angor 2023)»). Kortet fulgte opp regelen «Hvor mye
  olje regner vi med når noe stekes i frityr?» (fe7a3524, svar «Kildebelagt opptak»).
- **Kilde-id:** `src-angor-2023-falafel`.
- **Referanse:** Angor, M. (2023). *Reducing oil absorption of falafel balls by using edible coating
  films containing dried orange-albedo powder or dried apple peel during deep frying.* Frontiers in
  Sustainable Food Systems 7:1156316. doi:10.3389/fsufs.2023.1156316.
- **Lisens:** CC BY 4.0 (åpen tilgang).

## Hva som brukes

- Kontrollgruppen uten belegg: **23,96 % olje** i ferdig stekt falafel (tabell 1, rad «0% C», og
  tabell 2, rad «Control»). Fukt: 40,87 %.
- Stekeforhold: solsikkeolje, 180 ± 5 °C, 3 minutter, elektrisk frityrgryte.
- Brukes i `packages/domain/src/fryingOilUptake.ts` (ADR 0184 pkt. 11).

## Utregning og antakelse

Olje (g) = 0,2396 × rå vekt av ingrediensene som stekes. Studien oppgir ikke vekt før og etter steking,
så koden antar at stekt vekt ≈ rå vekt (vannet som damper bort ≈ oljen som tas opp). Antakelsen står
ordrett i forslaget som kontrolleres.

## Forbehold

- Gjelder bare falafel. Andre frityrstekte retter trenger egen godkjent kilde.
- Én studie, én deig (kjøpt på lokalt marked i Jordan) og ett stekeforhold.
- Basis for prosentene (våt/tørr) er ikke oppgitt. Tallet tolkes som andel av stekt vekt.
