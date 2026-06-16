# Kildevurdering og beslutning: Kassalapp – pris (kr per porsjon)

> **Beslutningsprotokoll.** Kassalapps dagligvare-/pris-API er **menneskelig godkjent** av repo-eier
> som kilde for `price`. Opprinnelig `allowedUse: restricted` (2026-06-14); **hevet til
> `allowedUse: full` 2026-06-15** fordi repo-eier behandler prosjektet som ikke-kommersielt.
> Gratis-tilgangen er fortsatt bare for ikke-kommersiell bruk (se forbeholdet under). Brukes til et
> nøytralt **kr/porsjon-ESTIMAT** (faktatall), ikke en pris-skår (ADR 0036-ånd, ADR 0078).
> Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-14 (godkjent `restricted`); **2026-06-15** (hevet til `full`).
- **Beslutningstaker:** repo-eier (menneskelig review). «Jeg har fått en API-nøkkel til Kassalapp …
  Denne tilfredsstiller nok kravene. Jeg har bare gratis-tilgangen som er tiltenkt hobbybruk.»
  Senere besluttet repo-eier at prosjektet behandles som ikke-kommersielt, og hevet `allowedUse` til
  `full`.
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["price"]` (fra 2026-06-15).
- **Kilde-id:** `src-kassalapp`.
- **Hva vi bruker:** faktiske norske butikkpriser per produkt (kassal.app), regnet om til NOK/kg og
  matet inn i kr/porsjon-estimatet.

## Grunnlag for godkjenning

- Gir **faktiske priser** (det SSB ikke gir – SSB er bare prisindeks/utvikling), så vi kan lande på
  et konkret kr/porsjon-estimat.
- Norsk, maskinlesbart API (Bearer-token), godt egnet for kontrollert, attribuert henting.

## Krav til bruk

- **Oppgi Kassalapp som kilde** (attribusjon) der pris vises i brukerrettet tekst.
- **Kun ikke-kommersiell/hobbybruk** på gratis-tilgangen. Prosjektet er i dag et hobbyprosjekt.

## Avgrensning av godkjenningen

- Gjelder **bare `price`**.
- **`allowedUse: full`** (fra 2026-06-15): prisbevis er publiserbart for `price` i det
  **ikke-kommersielle** prosjektet (`assessEvidenceSourceApproval` krever `full`). Forbeholdet under
  gjelder fortsatt: gratis-tilgangen tillater ikke kommersiell bruk.

## ⚠️ Forutsetninger for live henting (repo-eier-/miljøhandlinger)

1. **Egress-allowlist:** `kassal.app` må legges i kjøremiljøets egress-innstillinger (Claude Code på
   web – miljøoppsett). Uten dette svarer et forsøk «host not in allowlist».
2. **API-nøkkel:** sett `KASSALAPP_API_TOKEN=<bearer-token>` i `.env` lokalt (gitignored) og som
   GitHub-secret i miljøet. Nøkkelen er en hemmelighet og committes ALDRI.

Inntil begge er på plass hentes ingen priser; klienten (`@etisk-mat/public-data`, ADR 0078) feiler
trygt og forklarende.

## Caveats

- Butikk-/tidspunktspesifikke priser; ett produkt er et representativt valg for en ingrediens
  (ingrediens→produkt-mapping har usikkerhet → moderat confidence).
- Produkt-feltnavnene bør bekreftes ved første live henting (klientens skjema er tolerant).
- **Kommersiell lansering krever betalt Kassalapp-tilgang + ny vurdering av `allowedUse`.**

## Kort konklusjon

- **Status:** `approved` + `allowedUse: full` for `price` (godkjent 2026-06-14, hevet til `full`
  2026-06-15 for det ikke-kommersielle prosjektet).
- **Bruk:** faktiske butikkpriser → kr/porsjon-estimat (faktatall, ingen skår), med Kassalapp-attribusjon.
- **Live tatt i bruk (2026-06-14, ADR 0079):** egress + `KASSALAPP_API_TOKEN` på plass; feltnavn bekreftet
  (avvik: pakkestørrelse ofte i navnet – håndtert konservativt). Kuratert ingrediens→produkt-mapping
  (`ingredientMap.ts`) + committet snapshot (`fixtures/kassalapp-price-selection.json`) → «≈ X kr per
  porsjon» vises på oppskriftssidene. `ing-mvt-miso` utelatt (ingen prisdata) – ingen pris fabrikkeres.
