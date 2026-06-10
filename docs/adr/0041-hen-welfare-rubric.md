# ADR 0041: Verpehøne-velferdsrubrikk (welfare-rubric-hen@0.1.0)

- Status: Akseptert (forslag for review)
- Dato: 2026-06-10
- Relatert: ADR 0034 (`welfare@1.0.0`), ADR 0038 (fiskerubrikk 0.1.0),
  `docs/source-policy/reviews/` (Animalia)

## Kontekst

`welfare@1.0.0` (ADR 0034) scorer animalske ingredienser fra fem Welfare Quality-delskårer (`wq_*`).
For oppdrettsfisk avbilder `welfare-rubric@0.1.0` (ADR 0038) kildebelagt sjøfasedødelighet til `wq_*`.
Av ingrediensene våre er **egg** det eneste landdyrproduktet. Animalia «Kjøttets tilstand 2025»
(godkjent kilde, `src-animalia-kjottets-tilstand`) gir norske velferdsfakta for verpehøns – men
**beregner ikke verpehøne-dødelighet (16–71 uker)**, så vi mangler den rene kvantitative ankeren fisk
har.

## Beslutning

Innfør `mapHenWelfareRubric` (`welfare-rubric-hen@0.1.0`) som avbilder verifiserbare, KVALITATIVE
norske velferdsfakta til `wq_*`:

- **Forbud mot tradisjonelle bur (fra 2012)** → frittgående/miljøinnredning. Reelt, kildebelagt
  velferdsløft → `wq_environment` og `wq_behaviour` heves vesentlig over bur.
- **Dyrevelferdsprogram for verpehøns (fra 2020)** → systematisk velferdsarbeid → liten bonus.
- **Svært god norsk fjørfehelse, lavt legemiddelforbruk** → `wq_health` moderat (kvalitativt forankret,
  ikke en mortalitetskurve).
- `wq_slaughter`/`wq_feeding` er konservative sjablonger (som fiskerubrikkens ikke-dødelighetsdelskårer).

Verdiene er **foreløpige og kalibrerbare** (vedtas/justeres i review) og endrer ikke `welfare@1.0.0`.
Confidence på de importerte bevisene er lav (0.35), lavere enn fisk (0.4), fordi forankringen er
kvalitativ.

## Avgrensninger

- **Hannkyllingdestruksjon** fanges ikke av `wq_*`-delskårene; det er et etisk forhold som hører
  hjemme i etikk-/forbeholdslaget og adresseres separat senere.
- Rubrikken gjelder verpehøns/egg. Storfe/gris/slaktekylling får egne rubrikker når slike
  ingredienser legges inn (Animalia har data for disse: DVP-status, død under transport, bedøving,
  kassasjon).

## Konsekvenser

- Egg får en reell, kildebelagt dyrevelferdsskår (tidligere uskåret), som mater etikk-skåren.
- Rubrikken er bevisst konservativ og tydelig merket; den er ikke en endelig ratifisert metodikk.
