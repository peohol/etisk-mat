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
- **Referanse:** Veterinærinstituttet, *Fiskehelserapporten* (årlig). Konkret årgang og sidetall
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
- Komplementeres senere av Mattilsynets åpne tilsynsdata (egen, ikke ennå godkjent kilde –
  `src-mattilsynet-opendata`).
