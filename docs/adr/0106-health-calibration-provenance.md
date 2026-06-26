# ADR 0106: Kalibrerings-provenans for helseskåren (terskel → kilde)

- Status: Akseptert
- Dato: 2026-06-26
- Relaterte: ADR 0077 (innhenting fra Helsedirektoratet/SSB – åpnet datakranen), ADR 0100/0101
  (health@1.2.x, kalibrering av terskler mot kildebelagte referanser), ADR 0102 (referanseverdier,
  NNR 2023), ADR 0096 (re-skoping), CLAUDE.md-prinsipp 1 (provenance) og 9 (deterministiske tall)

## Kontekst

`health@1.2.1` (ADR 0101) kalibrerte de foreløpige tersklene i nærings­profil­modellen mot etablerte,
kildebelagte referanser: EU-ernæringspåstander (Forordning (EF) 1924/2006), britiske FSA-trafikklys,
WCRFs energitetthetsbånd og Helsedirektoratet/NNR 2023. Koblingen «terskel → kilde» lå imidlertid
BARE som prosa i kodekommentarer og i `docs/scoring/health-1.2.1.md`:

- Den var ikke maskinlesbar – kunne ikke vises i appen eller valideres.
- Ingenting bandt formelen til kildene. Dokumentasjons­tabellen kunne drive fra koden uten at noe
  fanget det.
- Etter at ADR 0077 åpnet Helsedir-datakranen (committet metodikk-snapshot i `@etisk-mat/public-data`)
  fantes det ingen eksplisitt lenke fra helse­formelen til de normative Helsedir-dokumentene den
  påberoper seg.

Dette er det «mapping»-steget ADR 0077 lot stå åpent – men avgrenset til provenans/forklarbarhet, IKKE
til å vekte normativt innhold inn i en ny skårkomponent (se «Avgrensning»).

## Beslutning

Innfør et versjonert, strukturert kalibrerings-provenansdatasett i `@etisk-mat/scoring`
(`healthCalibrationProvenance.ts`, `health-calibration-provenance@1.0.0`):

1. **Ett anker per kalibrert terskel** (`HEALTH_CALIBRATION_ANCHORS`): komponent, terskelverdi, basis,
   kildeetikett, og enten en kilderegister-id (`sourceRecordId`) når kilden er i registeret
   (Helsedir/NNR) eller en ekstern referanse (EU/FSA/WCRF). Mikronæringsreferansene får et eget
   kvalitativt anker (`HEALTH_MICRONUTRIENT_CALIBRATION`).
2. **Drift-sikkerhet:** Terskel­konstantene i `healthV2.ts` er nå eksportert, og ankrene peker på dem
   via `HEALTH_CALIBRATION_LIVE`. En test feiler hvis et dokumentert `threshold` ≠ kodens levende
   verdi, og hvis en kalibrert konstant ikke er dekket av et anker. Doc-tabellen kan dermed ikke
   lenger drive fra formelen.
3. **Kryss-validering mot kilderegisteret:** En test i `@etisk-mat/sources` slår opp hver
   `sourceRecordId` ankrene viser til via `findSourceRecord` – så en referanse til en kilde som ikke
   finnes (eller er fjernet) fanges. Salt-per-porsjon-ankeret bindes til `src-helsedir-kostrad`, samme
   kilde-id som Helsedir-metodikk-snapshotet (ADR 0077) dokumenterer; mikronæring til
   `src-helsedir-referanseverdier` + `src-nnr-2023`. Koblingen går via id-en, så `scoring` får INGEN
   ny runtime-avhengighet til `sources`/`public-data` (ingen pakke­syklus).
4. **Surfacing:** `/kilder` viser nå et klartekst-kort «Slik er helsevurderingen kalibrert» under
   «Faglig grunnlag for helsevurderingen», generert fra datasettet (ingen håndskrevne tall).

### Avgrensning (bevisst)

Dette ENDRER INGEN skårverdi og innfører INGEN nye vekter – det er en provenans-/forklarbarhetsmodell
over en formel som allerede finnes. Å vekte kostråd direkte inn i en ny skårkomponent (som ville
flytte publiserte skår) krever en egen modellbeslutning og reell kalibreringsdata, og gjøres fortsatt
IKKE (ville ellers bryte prinsipp 9 om at numeriske fakta aldri fabrikkeres). Tersklene er fremdeles
heuristiske – ikke en validert medisinsk helsevurdering.

## Konsekvenser

- Helse­kalibreringen er nå **sporbar helt ned til kildene**, inkludert de normative Helsedir-
  dokumentene fra ADR 0077, og **drift-sikret** av tester – koden er sannhetskilden.
- `healthV2.ts` eksporterer terskel­konstantene (ren tilleggs­eksport, ingen oppførsels­endring).
- `/kilder` forklarer for brukeren hvilken kilde hver helse-grense bygger på.
- Naturlig neste steg (uendret fra ADR 0077): en eventuell, versjonert helse-formel som vekter
  normativt kostråd-innhold direkte inn – en egen modellbeslutning med reell kalibrering, ikke gjort
  her.
