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
- Komplementeres senere av Mattilsynets åpne tilsynsdata (egen, ikke ennå godkjent kilde –
  `src-mattilsynet-opendata`).

## Provisorisk wq_*-avbildning (i bruk, ikke ratifisert)

Et lite kildebelagt utvalg er importert i `apps/web/src/data/sourced-impact.ts` for ingrediensen
`ing-oppdrettslaks`. Fordi `welfare@1.0.0` konsumerer `wq_*`-delvurderinger i `[0, 100]` (ikke rå
dødelighet), er rapportens funn avbildet **konservativt** (i tråd med den godkjente strenge
fiskemodellen):

| Delskår | Verdi | Begrunnelse (fra rapportens funn) |
| --- | ---: | --- |
| `wq_health` | 25 | Høy sjøfasedødelighet (14,2 % laks i sjøfasen, 2025), sykdoms-/skadebyrde |
| `wq_environment` | 35 | Sjømerd: vannkvalitet, lakselus, tetthet |
| `wq_behaviour` | 40 | Begrenset naturlig atferd |
| `wq_slaughter` | 45 | Håndtering/avlusing og slaktemetode |
| `wq_feeding` | 55 | Fôring i hovedsak ivaretatt |

De **rå tallene er verifisert** mot den opplastede rapporten (`sources/fiskehelserapporten-2025.pdf`,
s. 7–8: 14,2 % beregnet dødelighetsrisiko for laks i sjøfasen, 54,8 mill. døde laks).

**Status:** avbildningsrubrikken (rå funn → `wq_*`) er **foreløpig og ikke vedtatt**. Hvert bevis har
moderat confidence (0.4) og et eksplisitt forbehold – usikkerheten ligger i *mappingen*, ikke i
kildetallet. En egen, godkjenningspliktig mappemetodikk bør ratifisere terskler/vekter før dette
regnes som en endelig velferdsvurdering.
