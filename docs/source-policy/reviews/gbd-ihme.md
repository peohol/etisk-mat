# Kildevurdering og beslutning: GBD 2019 / IHME – Dietary Risk Exposure Estimates (1990–2021)

> **Beslutningsprotokoll.** IHMEs Global Burden of Disease-data (Dietary Risk Exposure Estimates
> 1990–2021) er **menneskelig godkjent** av repo-eier som kilde for `scoring_methodology`
> (`approved + full`). **Ikke-kommersiell lisens:** godkjenningen til `full` gjelder kun fordi
> prosjektet behandles som **ikke-kommersielt**, og **må revurderes før en eventuell
> kommersialisering**. Se `docs/source-policy/source-approval-policy.md` for flyten.

## Beslutning (protokoll)

- **Dato:** 2026-06-15
- **Beslutningstaker:** repo-eier (menneskelig review). «GBD 2019 / IHME Dietary Risk Exposure
  Estimates 1990–2021 … kan settes til approved og allowedUse = full.»
- **Status:** `approved` + `allowedUse: full` for `allowedForDimensions: ["scoring_methodology"]`.
- **Kilde-id:** `src-gbd-ihme`.
- **Hva vi bruker:** eksponerings-/inntaksnivå og relativ risiko per kostholdsrisikofaktor som
  grunnlag/validering for **helse-skåringsmetodikken** (ikke per-ingrediens-næringstall).

## Grunnlag for godkjenning

- **Sterkeste maskinlesbare kilde** for epidemiologiske utfall og kosteksponering per matgruppe; høy
  faglig kvalitet.
- **Lisens: IHME Free-of-Charge Non-Commercial User Agreement** – fri bruk til **ikke-kommersielle**
  formål med kildeangivelse (IHME/GBD).

## ⚠️ Ikke-kommersielt forbehold (viktig)

- `allowedUse: full` gjelder **kun så lenge prosjektet er ikke-kommersielt**. Dataene bygges inn under
  denne forutsetningen.
- **Før en eventuell kommersialisering** må det innhentes en **egen lisens fra IHME** (eller GBD/IHME-
  data fjernes/erstattes). Dette er parallelt med Kassalapp-forbeholdet (gratis-tilgang er
  ikke-kommersiell).

## Krav til bruk

- **Oppgi IHME/GBD som kilde** (attribusjon) der tall/avledninger vises.

## Avgrensning av godkjenningen

Gjelder **bare `scoring_methodology`** (grunnlag/validering for helsemetodikken). **Ikke** godkjent
for direkte per-ingrediens-næringstall (det er Matvaretabellens rolle), og ikke for andre dimensjoner.

## Caveats

- Ikke-kommersiell lisens – se forbeholdet over.
- Verdier hentes **manuelt** fra GHDx-resultatverktøyet med presis sitering; ingen crawling.
- Globale estimater; norsk kontekst vurderes der det er relevant.

## Kort konklusjon

- **Status:** `approved + full` for `scoring_methodology` (besluttet 2026-06-15), **betinget av at
  prosjektet er ikke-kommersielt**.
- **Bruk:** kosteksponering/relativ risiko som metodisk grunnlag for helseskåren, med IHME/GBD-attribusjon.
- **Neste steg:** revurder lisens før en evt. kommersialisering; koble eksponerings-/risikotall til den
  versjonerte helse-skåringsmetodikken.
