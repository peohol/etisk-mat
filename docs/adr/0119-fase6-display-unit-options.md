# ADR 0119: Fase 6 (del 1) – visningsenhets-alternativer (`displayUnitOptions`)

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (problem 5 + Fase 6, enheter/mengder);
  ADR 0006 (display-/kanoniske enheter, `stk`-omregning). CLAUDE.md-prinsipp 7 (tillatte visningsenheter).

## Kontekst

`packages/domain/src/units.ts` hadde `displayToCanonical` (visningsenhet → kanonisk g/ml), men ikke det
OMVENDTE: gitt en kanonisk mengde (g/ml) + ingrediensdata (tetthet, standardvekt), hvilke
VISNINGSENHETER kan mengden vises i, og med hvilken mengde? Visjonen (problem 5) krever at en ingrediens
med tetthet kan vises som både masse og volum, at små volum (< 60 ml) også tilbyr ts/ss mens store volum
holder seg til ml, og at `stk`↔`g` tilbys når standardvekt finnes. Dette er grunnlaget for enhets-
veksling i UI-et (senere slice) og må være rent og deterministisk (ingen LLM, ingen henting).

## Beslutning

Ny ren funksjon `displayUnitOptions(canonical, facts)` (domene) som returnerer de gyldige
`DisplayUnitOption`-ene (enhet + mengde + `primary` + `derived`):

1. **Masse (`g`)**: `g` er hovedvisning (`primary`). Med tetthet vises også `ml` (= g/tetthet); er volumet
   < `SMALL_VOLUME_ML_THRESHOLD` (60 ml), også `ts`/`ss`. Med standardvekt vises også `stk` (= g/standardvekt).
2. **Volum (`ml`)**: `ml` er hovedvisning. Er volumet < 60 ml, vises også `ts`/`ss` (deterministisk, ingen
   ingrediensdata). Med tetthet vises også `g` (= ml × tetthet).
3. **`derived`**: `true` når visningen avhenger av tetthet/standardvekt (visningslaget markerer disse som
   anslag når det underliggende tallet selv er et anslag – funksjonen kjenner ikke kildekvaliteten).
   `ts`/`ss` fra et VOLUM er deterministiske (`derived: false`).
4. **60 ml-terskelen** er en navngitt konstant (`SMALL_VOLUME_ML_THRESHOLD`); nøyaktig 60 ml regnes som
   «stort» (kun ml). Sammenligningen bruker en liten toleranse (`isSmallVolume`, 1e-9) så et tetthets-
   utledet volum som EGENTLIG er 60 ml ikke faller så vidt under terskelen pga. flyttall (f.eks.
   `66 / 1.1 === 59.99999999999999`) og feilaktig regnes som lite (Codex P2). Ugyldig tetthet/standardvekt
   (≤ 0) ignoreres. Avrunding overlates til visningslaget (funksjonen returnerer uavrundede tall).

## Konsekvenser

- Domene-kjernen for utvidet enhetsvisning (Fase 6) er på plass og fullt testet, uten å endre noen
  brukerflate ennå. Neste slice kobler den på ingrediens-/oppskriftsvisningen (enhets-veksling) og
  håndterer telte delenheter (fedd/skive/båt) som IKKE skal bruke hel-vare-vekt (ADR 0099).
- Holder seg innenfor de tillatte visningsenhetene (`g`/`ml`/`ts`/`ss`/`stk`, prinsipp 7) og ADR 0006s
  skille mellom deterministiske og ingrediensavhengige omregninger.
- **Gjenstår (Fase 6):** UI-veksling + per-porsjon-skalering som bruker dette, delenhets-standardvekter,
  og «vis anslag tydelig» når tetthet/standardvekt mangler.
