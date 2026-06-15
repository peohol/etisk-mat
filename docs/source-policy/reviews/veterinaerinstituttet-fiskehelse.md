# Kildevurdering og beslutning: Veterinærinstituttet – Fiskehelserapporten (dyrevelferd)

> **Beslutningsprotokoll.** Veterinærinstituttets Fiskehelserapport er **menneskelig godkjent** som
> kilde for `animal_welfare` (`approved + full`). Faktatall (dødelighet, velferdshendelser m.m.)
> gjengis **manuelt** med eksplisitt, sporbar sitering (rapport + årgang + side). Ingen scraping eller
> live API-avhengighet i runtime. Se `docs/source-policy/source-approval-policy.md`.

## Beslutning (protokoll)

- **Dato:** 2026-06-10
- **Beslutningstaker:** repo-eier (menneskelig review).
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["animal_welfare"]`.
- **Kilde-id:** `src-veterinaerinstituttet-fiskehelse`.
- **Referanse:** Veterinærinstituttet, *Fiskehelserapporten* (årlig; siste: 2025). Konkret årgang og sidetall
  oppgis per `EvidenceItem` ved import.

## Grunnlag for godkjenning

- Repo-eier har gitt klarsignal til å bruke **publiserte artikler/rapporter fra Veterinærinstituttet**
  så lenge de **refereres til på en sporbar måte**.
- Åpent publisert institusjonell overvåkingsrapport; **faktatall er ikke opphavsrettsbeskyttet** og
  gjengis med kildehenvisning (vi reproduserer ikke rapportens tekst/figurer utover sitering).
- Autoritativ norsk kilde for oppdrettsfiskens helse/velferd – sentral for den **strenge fiskemodellen**
  i `welfare@1.0.0` (dødelighet, håndtering/avlusing, vannkvalitet, slaktemetode).

## Avgrensning av godkjenningen

Gjelder **bare `animal_welfare`**. Ikke godkjent for andre dimensjoner.

## Attribution-krav

- Brukerrettet tekst som viser velferdsvurderinger avledet herfra skal **oppgi Veterinærinstituttet /
  Fiskehelserapporten (med årgang)** som kilde.
- Importerte `EvidenceItem`/`SourceMetadata` spores via `sourceRecordId = src-veterinaerinstituttet-fiskehelse`
  med presis referanse (årgang, side) i `claim`/`notes`.

## Caveats / ved senere bruk

- Rapporten gir **aggregerte nasjonale tall**; disse må oversettes til artsspesifikke
  velferdskriterier (`wq_*`-bevis i `[0,100]`) før de mater scoring – en egen, dokumentert
  mappemetodikk.
- Verdier legges inn **manuelt** med sitering – ingen API/crawling i v1.
- Komplementeres senere av Mattilsynets åpne tilsynsdata (egen, godkjent kilde –
  `src-mattilsynet-opendata`, `approved + full` for `animal_welfare`; ingen live henting i v1).

## wq_*-avbildning via vedtatt rubrikk (welfare-rubric@0.1.0)

Et lite kildebelagt utvalg er importert i `apps/web/src/data/sourced-impact.ts` for ingrediensen
`ing-oppdrettslaks`. Fordi `welfare@1.0.0` konsumerer `wq_*`-delvurderinger i `[0, 100]` (ikke rå
dødelighet), kjøres rapportens funn gjennom den vedtatte rubrikken `welfare-rubric@0.1.0`
(`mapFishWelfareRubric`, ADR 0038), konservativt (streng fiskemodell):

| Delskår | Verdi | Begrunnelse (rubrikk fra rapportens funn) |
| --- | ---: | --- |
| `wq_health` | 28,2 | Sjøfasedødelighet 14,2 % via vedtatt kurve (≤5→70 … ≥20→10) |
| `wq_environment` | 35 | Sjømerd: lus/vannkvalitet/tetthet (sjablong) |
| `wq_behaviour` | 40 | Begrenset naturlig atferd (sjablong) |
| `wq_slaughter` | 45 | 55 − 10 for stressende avlusing |
| `wq_feeding` | 55 | Fôring i hovedsak ivaretatt (sjablong) |

De **rå tallene er verifisert** mot den opplastede rapporten (`sources/fiskehelserapporten-2025.pdf`,
s. 7–8: 14,2 % beregnet dødelighetsrisiko for laks i sjøfasen, 54,8 mill. døde laks).

**Status:** avbildningen er nå **vedtatt og versjonert** (`welfare-rubric@0.1.0`, ADR 0038,
`docs/scoring/welfare-rubric-0.1.0.md`); importlaget kaller `mapFishWelfareRubric` i stedet for å
hardkode `wq_*`. Confidence holdes moderat (0,4) fordi rubrikken er en tidlig versjon – sjablongene
for lus/vannkvalitet strammes når egne rådata-bevistyper innføres.
