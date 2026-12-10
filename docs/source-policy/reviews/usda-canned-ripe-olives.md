# Kildevurdering og beslutning: USDA-standarden for hermetiske oliven (`density`)

> **Beslutningsprotokoll.** USDA-standarden er **menneskelig godkjent** som kilde for andel avrent vekt
> for oliven i lake (`approved` + `full`, `allowedForDimensions: ["density"]`). Tallene transkriberes
> manuelt med presis sitering. Ingen scraping og ingen API.

## Beslutning (protokoll)

- **Dato:** 2026-12-10
- **Beslutningstaker:** repo-eier, på beslutningskortet «Hvilken kilde skal gi andelen avrent vekt for
  oliven i lake?» (valgt: «USDA-standarden (ca. 40 %)»). Kortet fulgte opp regelen «Hvordan finner vi
  prisen på oliven uten lake?» (11c5fc94, svar «Fast avrent andel»).
- **Kilde-id:** `src-usda-canned-ripe-olives`.
- **Referanse:** U.S. Department of Agriculture, Agricultural Marketing Service. *United States
  Standards for Grades of Canned Ripe Olives*, 3. utgave, gjeldende fra 13.09.1983 (48 FR 41011).
  <https://www.ams.usda.gov/grades-standards/canned-ripe-olives-grades-and-standards>
- **Lisens:** amerikansk offentlig dokument (public domain).

## Hva som brukes

§ 52.3755 «Minimum drained weights», boks 300 × 407 (No. 300), størrelse small til large:

| Tabell | Verdi |
| --- | --- |
| II, hele oliven (whole) | 7,75 oz = 219,7 g |
| II, uten stein (pitted) | 6,0 oz = 170,1 g |
| III, vannkapasitet | 15,2 oz = 430,9 g |

Andel avrent vekt = minste avrente vekt / vannkapasitet: uten stein, fylte og i skiver 0,395; hele
0,510. Utregningen står i `packages/public-data/src/kassalapp/drainedFraction.ts` (ADR 0191).

## Forbehold

- Minstekrav, ikke gjennomsnitt. Norske glass ligger ofte rundt 50 % (for eksempel 340 g med lake og
  170 g avrent), så prisen per kilo blir et øvre anslag.
- Andelen er regnet mot boksens vannkapasitet, brukt som tilnærming til pakningens vekt med lake.
- Gjelder bare oliven. Varer i liter regnes ikke om.
