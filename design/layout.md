# Layout

Peder godkjente **«Din blanding»** 29. desember 2026, etter å ha prøvd fire retninger i et interaktivt verksted (PR 876) og
sendt tilbakemeldinger på hver side. Grunnlaget er et rolig, raffinert uttrykk: bildene og teksten bærer siden, ikke rammer
og skygger.

## Regler

- **Hjørner:** `--em-r` på flater, knapper og felt, `--em-r-image` på små bilder, `--em-r-chip` på etiketter. Runde hjørner er
  bare til det som er rundt: ikonknapper, tall-merker, stolper og flata bak valgt fane på mobil.
- **Flater:** ingen skygge på kort, ingen løft når pekeren er over, og ren bakgrunn. Skygge er bare til det som flyter over
  siden, som nedtrekk og vinduer. Lister får linjer mellom radene, ikke et kort per rad.
- **Merker** er tekst med ikon, uten flate. Bare etiketter som ligger på et bilde, har egen flate (`emd-label`).
- **Knapper:** én grønn hovedhandling per sted. Resten er `em-btn--ghost`.
- **Topp på oppskrift og ingrediens:** tittel, bilde med korte fakta som etiketter, beskrivelse, vurderinger og knapper, i den
  rekkefølgen. Rettstype og måltid vises ikke der, men brukes i filteret.
- **Forklaringer** ligger bak en knapp (`Notes`), for eksempel «Om mengdene». Forbehold som endrer hva man bør gjøre, som
  allergener og manglende tall, skal alltid være synlige.
- **Paneler ved siden av en liste** slutter over kanten av vinduet, ruller for seg selv og tones ut der det er mer
  (`useRoomBelow` og `useScrollHints` i `scroll-panel.ts`).
- **Mobil:** ingen toppmeny. Logoen står ved overskriften på forsiden, og bunnfanene er menyen. Filteret er et eget vindu med
  «Vis N oppskrifter» fast nederst.
- **Admin** følger det samme. Tailwind-klassene (`bg-amber-50`, `rounded` osv.) henter farger og hjørner fra tokenene, satt opp
  i `apps/web/tailwind.config.ts`. Knapper er `em-btn` der også.

## Felles deler

| Del | Brukes til |
| --- | --- |
| `LinkRow` i `emd-cards--rows` | Rader med bilde og navn: ingredienser, søk, «Brukes i» |
| `HeroPhoto` | Bildet øverst med etiketter |
| `Notes` | Forklaringer bak en knapp |
| `CoverageDial` | Hvor mye av en rett man har. Tallet står alltid ved siden av |
| `Sheet` med `full`, `dense` og `footer` | Vindu i full skjerm på mobil, tett vindu, og fast knapp nederst |

## Ikke prøvd

Safari på iPhone, og ingen andre enn Peder har prøvd layouten.
