# ADR 0106: `rem`-baserte størrelser via design-tokens (tekst og avstand)

Status: akseptert
Dato: 2026-06-26

## Kontekst

Mange størrelser i web-appen er definert i absolutte piksler (`px`) – både skriftstørrelser,
avstander (`margin`/`padding`/`gap`) og hjørneradier. Det fungerer visuelt, men har én konkret
ulempe for tilgjengelighet: tekst og layout satt i `px` respekterer ikke brukerens egen
grunn-skriftstørrelse i nettleseren. Brukere som skrur opp standard tekststørrelse (vanlig ved
svekket syn) får da et grensesnitt som ikke vokser. For en plattform med potensielt eldre brukere
er dette en reell, om enn udramatisk, mangel.

`rem` løser dette: 1 `rem` er relativt til rotelementets skriftstørrelse, som brukeren styrer i
nettleseren. Skriftstørrelser og avstander i `rem` skalerer derfor sammen med brukerens innstilling.

Vi har allerede et token-lag for farger, skygger, fonter og radier i `.em-app` (i
`apps/web/src/app/globals.css`), men ingen eksplisitt skala for tekststørrelse eller avstand – og
radiene var i `px`.

## Beslutning

1. **Konvensjon:**
   - **Tekststørrelse og avstand** (font-size, margin, padding, gap, og lignende layout-mål) skal
     uttrykkes i `rem`, fortrinnsvis via design-tokens (se under).
   - **Hårfine streker og kantlinjer** (typisk `1px`-`border`, `outline`, fokusring-tykkelse) og
     skygge-offset beholdes i `px`. Disse skal ha en fast fysisk størrelse uavhengig av tekst.
   - Vi setter **aldri** en eksplisitt `font-size` på `html`/`:root` i `px`, da det ville overstyre
     brukerens nettleserinnstilling og oppheve hele gevinsten. Rot-størrelsen forblir nettleserens
     standard (typisk 16 px).

2. **Token-skalaer (dette ADR-et innfører dem):**
   - En **avstandsskala** `--em-space-1 … --em-space-8` i `rem`.
   - En **typeskala** `--em-text-xs … --em-text-2xl` i `rem`.
   - Eksisterende **radiusskala** `--em-r-sm … --em-r-xl` konverteres fra `px` til `rem`. Verdiene er
     valgt slik at de er pikselidentiske ved standard rot-størrelse (16 px), så ingen visuell endring
     inntreffer i dag – men radiene skalerer nå med brukerens tekststørrelse. Siden disse tokenene
     allerede brukes via `var(--em-r-*)` overalt, propagerer endringen uten videre migrering.

3. **Inkrementell adopsjon (ingen stor-omskriving):** Vi konverterer **ikke** alle eksisterende
   `px`-verdier i én jafs. Den additive token-skalaen er et grunnlag; eksisterende inline-`px` og
   klasse-`px` migreres gradvis til tokens etter hvert som filene likevel endres. En samlet mekanisk
   konvertering gir stor diff, liten umiddelbar gevinst og risiko for små visuelle hopp, og unngås
   bevisst.

## Konsekvenser

- Nytt UI bør bruke `var(--em-space-*)` / `var(--em-text-*)` framfor rå `px` for avstand og tekst.
- Radier skalerer nå med brukerens tekststørrelse (ønsket); ingen visuell regresjon ved standard
  rot-størrelse.
- Tilgjengelighet forbedres gradvis: jo mer av appen som uttrykkes i `rem`, jo bedre respekteres
  brukerens skriftstørrelse.
- Konvensjonen er enkel å huske: `rem` for tekst og avstand, `px` for streker.

## Alternativer vurdert

- **La alt være `px`:** enklest, men ignorerer brukerens skriftstørrelse. Forkastet som standard for
  ny kode.
- **Konvertere hele kodebasen til `rem` nå:** stor diff og regresjonsrisiko uten tilsvarende
  umiddelbar verdi. Forkastet til fordel for inkrementell adopsjon.
- **`em` i stedet for `rem`:** `em` er relativt til foreldreelementets skrift og gir vanskelig
  forutsigbar kaskade for avstander. `rem` gir én stabil referanse. Forkastet.
