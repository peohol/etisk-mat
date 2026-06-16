# ADR 0093: Publiser med «Ikke vurdert» – hold tilbake bare de tynneste

Status: akseptert
Dato: 2026-06-16

> Reviderer **ADR 0089** (fullstendighets-gaten / parkering). Parkering-som-blokk erstattes av en
> mildere modell: oppskrifter publiseres også med manglende skårer, og bare de aller tynneste holdes
> tilbake. Denne ADR-en dekker **gjenbruks-reframingen** (steg 1); visningen («Ikke vurdert» + søk/
> sortering) og admin-utfyllingen følger i egne endringer.

## Kontekst

ADR 0089 innførte en fullstendighets-gate: en kanonisert oppskrift ble **parkert**
(`blocked_on_ingredients`) hvis EN substansiell ingredienslinje manglet en kjernedimensjon (masse,
ernæring eller miljø). Det løste et reelt problem (guacamole ble skåret på ~20 % av massen → en
villedende etikk-skår), men var for strengt: en ekte, nyttig oppskrift kunne bli usynlig fordi én
ingrediens manglet ett miljøtall.

Repo-eier har besluttet (2026-06-16) at det er et viktig mål at oppskrifter **skåres**, men at de
**i utgangspunktet skal kunne publiseres også med manglende skårer**. Mangler avgjørende
skåringselementer, skal det vises som «Ikke vurdert»/«Mangler datagrunnlag» (etikk-skåren uteblir),
og uskårede oppskrifter nedprioriteres (vises sist) i søk/sortering. Bare oppskrifter der vi nesten
ingenting kan regne ut (f.eks. ingen masse i det hele tatt) holdes tilbake – og da i en
**admin-kø** for utfylling, ikke som en blindvei.

Det viktige er at dette IKKE er i konflikt med ADR 0089s bekymring. Skåringslaget
(`recipeScoresV1`) er allerede bygget for å aldri holde retten tilbake: det returnerer `null` for en
dimensjon uten datagrunnlag og senker confidence etter dekning. Den egentlige regelen vi vil ha er:

> **Vis aldri en skår bygget på for tynt grunnlag – vis «Ikke vurdert» i stedet – men la oppskriften
> publiseres likevel.**

## Beslutning

### Tre nivåer i stedet for parker-eller-skår

1. **Publisert og skåret** – nok kildebelagt data; skåren vises (ev. med forbehold/«grovt estimert»).
2. **Publisert, men «Ikke vurdert» på dimensjoner uten nok grunnlag** – oppskriften vises (med kilde),
   manglende dimensjoner merkes «Ikke vurdert»/«Mangler datagrunnlag», og den rangeres sist i
   søk/sortering. (Visning + rangering implementeres i web; egen endring.)
3. **Holdt tilbake (admin-kø)** – KUN «de aller tynneste»: en oppskrift der vi ikke kan beregne noen
   skår overhodet. Status `blocked_on_ingredients` beholder navnet, men betyr nå «venter på
   datautfylling» (re-inntakbar: fyll data → kjør på nytt). Dette er ingen manuell innholds-review.

### Reframet gate (dette steget)

`assessIngredientReadiness` skiller nå to ting:

- **`viable`** (avgjør hold-tilbake): sant når MINST ÉN substansiell linje har BÅDE løst masse OG
  minst ett dimensjonsbevis (ernæring eller miljø) – altså at retten kan gi minst én delskår. Usant
  ⇒ for tynn ⇒ hold tilbake (`blocked_on_ingredients`).
- **`gaps`** (arbeidsliste): substansielle linjer som mangler en kjernedimensjon. Dette BLOKKERER
  ikke lenger – det driver «Ikke vurdert»-visningen og admin-utfyllingen. (Garnityr og uspesifisert
  mengde er fortsatt unntatt; ADR 0091s herdede N/A-regel for miljø brukes fortsatt til å skille
  ekte hull fra dokumenterte hull i arbeidslista.)

`runGatherEvidenceStep` holder nå bare tilbake når retten ikke er `viable`; ellers fortsetter den til
skåring som før.

### Hva som IKKE endres her (men kommer)

- **Publiseringsgaten** (`evaluatePublication`) beholder confidence-terskelen i dette steget, så en
  tynn-men-levedyktig oppskrift går fortsatt til `needs_review` (ikke `published`) inntil
  visnings-/publiseringsreframingen lander. Dermed publiseres INGEN villedende skår i mellomtiden.
- **Web**: «Ikke vurdert»/«Mangler datagrunnlag» + nedprioritering i søk/sortering.
- **Admin-utfylling**: CLI/fil-håndtrykk for å fylle inn manglende data (standardvekt, miljømapping)
  for tilbakeholdte oppskrifter; web-admin-side senere når auth innføres.

## Konsekvenser

- Færre falske parkeringer: en oppskrift der noe kan skåres slipper gjennom; bare de helt tynne
  holdes tilbake (admin-kø).
- ADR 0089s beskyttelse bevares ved at tynne dimensjoner vises som «Ikke vurdert», ikke som et tall
  på sviktende grunnlag.
- Arbeidslista (`gaps`) får en ny, bredere rolle: den forklarer «Ikke vurdert» og mater
  admin-utfyllingen, ikke bare parkeringsmeldingen.
