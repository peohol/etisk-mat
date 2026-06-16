# Handoff: Veiledet matlaging (veiledningsmodus) — redesign

## Oversikt
Dette er designspesifikasjonen for å gi **den veiledede matlagingsmodusen** (`apps/web/src/app/oppskrifter/[slug]/cook/`) et visuelt løft, slik at den følger Etisk Mat-designsystemet (varme nøytraler + leire, serif-display) i stedet for den generiske Tailwind-paletten (emerald/gray) som finnes i dagens `CookingMode.tsx`.

Redesignet dekker **både desktop og mobil/telefon** fra én komponent, og omfatter:
- Steg-for-steg-kort med typeetikett, serif-instruksjon og «Fullført»-merke
- «Finn frem»-avkryssingsliste (mise en place) gruppert etter ingredienskategori
- Forrige/Neste-knapper med sammendrag
- Timer-stripe nederst (parallelle timere)
- «Les opp»-bryter og «Start på nytt»
- Avslutnings-hilsen

## Om designfilene
Filene i denne pakken er **designreferanser laget i HTML/JSX** — en interaktiv prototype som viser ønsket utseende og oppførsel. De er **ikke produksjonskode som skal kopieres direkte inn**. Oppgaven er å **gjenskape dette uttrykket i det eksisterende kodemiljøet** (Next.js App Router + React + TypeScript + Tailwind i `apps/web`), med repoets etablerte mønstre.

Konkret betyr det i praksis: **behold `CookingMode.tsx` sin logikk og struktur uendret, og bytt kun ut presentasjonen** (Tailwind-klasser → designsystemets tokens/komponentstil). Se klasse-for-klasse-tabellen lenger ned.

> Prototypen er bygd som vanilla React (Babel in-browser) med CSS-klasser (`.emd-cook*`). I repoet kan du velge å beholde Tailwind (med tokens via `@theme`/CSS-variabler) eller skrive en egen CSS-modul/`globals.css`-blokk — det viktige er at de endelige verdiene (farger, radier, typografi, spacing) matcher tokensene under.

## Fidelity
**Hi-fi.** Endelige farger, typografi, spacing og interaksjoner. Gjenskap pikselnært med repoets egne verktøy.

## Rammer (fra oppdraget — må overholdes)
- **Endre kun presentasjonslaget:** `apps/web` og `packages/ui`. Ikke rør `packages/domain`, `packages/scoring`, `packages/repository`, `supabase/`, `.github/` eller domenelogikk/datahenting.
- **Bevar all oppførsel og logikk** (timere, tastaturnavigasjon, lagret framdrift/localStorage, TTS, wake lock, auto-fremrykk, server-lesing fra Supabase). Endre utseendet, ikke oppførselen.
- Brukerrettet tekst på **norsk bokmål**.
- Lever på en **ny branch** (f.eks. `design/claude-design`) og åpne en **PR mot `main`** — ikke push direkte til `main`.

---

## Designsystem — tokens
Definer disse som CSS-variabler (eller Tailwind-theme). Standardpalett er «Varme nøytraler + leire».

### Farger
| Token | Hex | Bruk |
|---|---|---|
| `--em-bg` | `#F1ECE2` | Sidebakgrunn |
| `--em-surface` | `#FFFFFF` | Kort/flater |
| `--em-surface-2` | `#FAF6EE` | Sekundær flate (Forrige-kort) |
| `--em-surface-sunken` | `#F3EEE4` | Nedsenket (progress-spor, deaktivert) |
| `--em-ink` | `#292420` | Primærtekst, Neste-knapp bg |
| `--em-ink-2` | `#6B6254` | Sekundærtekst |
| `--em-ink-3` | `#9A9080` | Svak tekst / ikoner |
| `--em-line` | `#E8E1D3` | Hårfine linjer/kantlinjer |
| `--em-line-strong` | `#DAD0BD` | Sterkere kantlinjer (avkryssingsbokser) |
| `--em-accent` | `#B0673E` | Leire — progress, primærknapp, timer-start, avkrysset boks |
| `--em-accent-ink` | `#8C4E2C` | Mørk leire — tekst på lys leire-bakgrunn |
| `--em-accent-soft` | `#F1E2D5` | Lys leire — aktiv «Les opp»-bakgrunn |
| `--em-data` | `#426079` | Skiferblå — «Finn frem»-chip, aktiv timer |
| `--em-data-ink` | `#324C61` | Mørk skifer-tekst |
| `--em-data-soft` | `#E4EBF0` | Lys skifer — aktiv timer-bakgrunn |
| `--em-warn-ink` | `#8A5E1A` | Varsel/ferdig timer-tekst |
| `--em-warn-soft` | `#F6EAD2` | Ferdig timer-bakgrunn |
| `--em-good` | `#4F6F5E` | Salvie — «Fullført», servering-chip |
| `--em-good-soft` | `#E3ECE5` | Lys salvie |

> Paletten kan byttes (slate/plum/forest) ved å overstyre `--em-accent*`/`--em-data*` på rot-elementet. I repoet kan dette droppes — standard «clay» holder.

### Typografi
| Token | Stack |
|---|---|
| `--em-font-display` | `"Source Serif 4", Georgia, serif` |
| `--em-font-ui` | `"Hanken Grotesk", system-ui, sans-serif` |
| `--em-font-mono` | `"IBM Plex Mono", ui-monospace, monospace` |

Steg-tekst og titler bruker **serif-display**. UI-tekst (etiketter, knapper) bruker grotesk. Mengder (`200 g`) bruker **mono**.

### Radier
`--em-r-sm: 8px` · `--em-r-md: 12px` · `--em-r-lg: 18px` · `--em-r-xl: 26px`

---

## Skjerm: Veiledet matlaging

### Layout (desktop)
- Sentrert kolonne, `max-width: 680px`, `padding: 30px 28px 150px` (bunn-padding gir plass til den faste timer-stripa).
- Vertikal flyt med `gap: 16px`: header → (Forrige-kort) → stegkort → Neste/Ferdig-knapp.
- Timer-stripa er `position: fixed` nederst i viewporten.
- Browsing-chrome (toppnav/søk) skjules — dette er en fokus-modus.

### Layout (mobil / telefon)
- Fyller hele telefonskjermen som en flex-kolonne (`height: 100%`).
- Topbar **og** bunnfaner skjules (fokus-modus).
- Innholdet (`.emd-cook__main`) scroller; **timer-stripa er en fast fotnote nederst i telefonen** (ikke fixed til viewport).
- `padding-top: 54px` på innholdet for å klarere iOS-statuslinje / dynamic island.
- Mindre typografi: tittel 23px, steg-tekst 21px, kortpadding 20px, ingen kort-skygge.

### Komponenter

**1. Header**
- Exit-lenke: `× Avslutt veiledning` (ikon: kryss 14px). Borderløs, `--em-ink-2`, hover `--em-accent-ink`. **Viktig:** ikke gjenbruk desktop-only klasser — egen klasse som finnes i delt CSS.
- Kontroller (høyre): «Start på nytt» (vises kun når framdrift finnes) og «Les opp · på/av». Pille-knapper, `height: 32px`, kantlinje `--em-line-strong`. Aktiv «Les opp»: bakgrunn `--em-accent-soft`, tekst `--em-accent-ink`.
- Tittel: serif, 30px (desktop) / 23px (mobil), `letter-spacing: -0.02em`.
- Framdrift: eyebrow «STEG X AV Y» (11px, uppercase, `letter-spacing .08em`, `--em-ink-3`) + prosent til høyre. Under: spor (`height 8px`, bg `--em-surface-sunken`, radius 999px) med fyll i `--em-accent`, `transition: width .35s`.
- Tips-linje (kun desktop): «Tips: piltaster, mellomrom (neste) eller backspace (forrige).»

**2. Forrige-steg-kort** (vises når `current > 0`)
- `--em-surface-2`-bakgrunn, 1px `--em-line`, radius `--em-r-md`, padding `11px 16px`.
- Eyebrow: `↑ Forrige` + ` · ✓ fullført` hvis forrige steg er fullført.
- Forhåndsvisning av forrige stegtekst (avkortet, ellipsis).

**3. Stegkort** (hovedelement)
- `--em-surface`, 1px `--em-line`, radius `--em-r-xl` (desktop) / `--em-r-lg` (mobil), padding 32px / 20px, skygge `0 12px 36px rgba(40,32,22,.06)` (kun desktop).
- Topp-rad: type-chip + ev. «✓ Fullført» (`--em-good`).
- **Type-chip** (norsk etikett, fargekodet — se tabell under).
- Stegtekst: **serif**, 27px / 21px, `line-height 1.32`, `text-wrap: pretty`.
- Ev. utstyrslinje (`Utstyr: …`) og sensorisk signal (`Tegn på at det er klart: …`, kursiv) — vises når data finnes.
- Ev. **Start timer**-knapp (se under).

**4. «Finn frem»-liste (mise en place)** — vises for steg av typen `gather_ingredients`
- Overskrift: «Finn frem — kryss av etter hvert.» (serif).
- Gruppert per ingredienskategori (eyebrow-overskrift per gruppe).
- Hvert element: full-bredde knapp, 1px `--em-line-strong`, radius `--em-r-md`, padding `11px 14px`. Venstre: avkryssingsboks (22×22, radius 7px). Tekst: `<mengde i mono> <ingrediensnavn (lowerFirst)>`.
- **Avkrysset:** boks fylles med `--em-accent` (hvit hake), elementet får `opacity: .5`, bakgrunn `--em-surface-2`, og teksten får `line-through`.
- Hover: kantlinje `--em-accent`.

**5. Start timer-knapp** (i stegkort, når steget har timer)
- Standard: `--em-accent`-bakgrunn, hvit tekst, pille, `height 42px`, klokke-ikon + «Start timer (M:SS)».
- Mens en timer kjører: deaktivert, `--em-surface-sunken`-bakgrunn, `--em-ink-3`-tekst, tekst «Vent til forrige timer er ferdig om M:SS».

**6. Neste / Ferdig**
- Neste: full-bredde, `--em-ink`-bakgrunn, hvit tekst, radius `--em-r-lg`, venstrejustert. Eyebrow «↓ NESTE» (opacity .62) + forhåndsvisning av neste steg.
- Ferdig (siste steg): full-bredde, `--em-accent`-bakgrunn, sentrert, hake-ikon + «Ferdig».

**7. Timer-stripe**
- Desktop: `position: fixed` nederst, blur-bakgrunn, 1px topp-linje.
- Mobil: fast fotnote i telefonen (`position: static`, `flex-shrink: 0`), horisontalt scrollbar ved flere.
- Hver timer = chip: klokke-ikon + etikett + mono-klokke + lukk-kryss.
  - Kjører: kantlinje `--em-data`, bakgrunn `--em-data-soft`, tekst `--em-data-ink`.
  - Ferdig: kantlinje `--em-warn-ink`, bakgrunn `--em-warn-soft`, tekst `--em-warn-ink`, viser «Ferdig!».

**8. Avslutnings-hilsen** (når fullført)
- Sentrert, fyller skjermen. Brandmerke (leire) øverst.
- Serif-tekst (30px / 23px, `line-height 1.4`, `text-wrap: balance`):
  «Måtte denne maten gi deg energi til å gjøre noe godt for andre og deg selv🙏»
- Under: svak «Tar deg tilbake til oppskriftene …». Fade-in-animasjon (0.6s).

### Type-etiketter og chip-farge (StepKind → norsk + tone)
| Kind | Etikett | Chip-tone |
|---|---|---|
| `preheat` | Forvarming | accent (leire) |
| `gather_ingredients` | Finn frem | data (skifer) |
| `gather_equipment` | Utstyr | data |
| `prep` | Klargjøring | neutral |
| `measure` | Oppmåling | neutral |
| `combine` | Blanding | neutral |
| `cook` | Steking | accent |
| `bake` | Steking i ovn | accent |
| `wait` | Venting | neutral |
| `rest` | Hviling | neutral |
| `serve` | Servering | good (salvie) |
| `note` | Merknad | neutral |

(De norske etikettene finnes allerede i `CookingMode.tsx` som `KIND_LABELS_NB` — behold dem; legg kun til chip-tonen.)

---

## Klasse-for-klasse: reskin av `CookingMode.tsx`
Erstatt dagens Tailwind-utility-klasser med designsystemets verdier. Behold all JSX-struktur og all logikk.

| Dagens (Tailwind) | Erstattes med (token/effekt) |
|---|---|
| `bg-emerald-500/600/700` (progress, knapper, timer) | `--em-accent` (`#B0673E`), hover `filter: brightness(1.06)` |
| `bg-emerald-100 text-emerald-800` (kind-chip) | Chip-tone per tabell over (data/accent/good/neutral) |
| `bg-emerald-50 border-emerald-500 text-emerald-800` (aktiv «Les opp») | `--em-accent-soft` / `--em-accent-ink` |
| `bg-gray-900 hover:bg-gray-700` (Neste-knapp) | `--em-ink`, hover `brightness(1.12)` |
| `border-gray-200 / -300` | `--em-line` / `--em-line-strong` |
| `text-gray-900` | `--em-ink` |
| `text-gray-600 / -500 / -400` | `--em-ink-2` / `--em-ink-3` |
| `bg-gray-200` (progress-spor, deaktivert) | `--em-surface-sunken` |
| `rounded-2xl` (stegkort) | `--em-r-xl` (26px) + serif stegtekst |
| `rounded-xl / -lg` | `--em-r-lg` (18px) / `--em-r-md` (12px) |
| `text-2xl font-medium` (blessing) | serif `--em-font-display`, 30px, `text-wrap: balance` |
| `text-xl leading-relaxed` (stegtekst) | serif, 27px, `line-height 1.32`, `text-wrap: pretty` |
| `border-amber-300 bg-amber-50 text-amber-900` (ferdig timer) | `--em-warn-ink` / `--em-warn-soft` |
| `border-emerald-200 bg-emerald-50 text-emerald-900` (kjørende timer) | `--em-data` / `--em-data-soft` / `--em-data-ink` |
| `🔊` emoji-knapp | linje-ikon (lyd) + «Les opp · på/av» |
| Avkryssingsboks `border-emerald-500 bg-emerald-500` | `--em-accent` fyll, hvit hake; ukrysset `--em-line-strong` |

Mengdene i «Finn frem»-lista skal settes i **mono** (`--em-font-mono`); legg `font-weight: 600` på selve mengden.

---

## Interaksjon og oppførsel (BEVAR ALT — kun visuell endring)
Alt dette finnes allerede i `CookingMode.tsx` og skal stå urørt:
- **Steg-bygging:** `buildGuidedSteps` (deterministisk, fra `packages/scoring`) — mise en place + ett steg per fritekstlinje, med heuristisk type og auto-gjenkjente timere. Ikke endre.
- **Avkryssing + auto-fremrykk:** når alt i mise en place er krysset av, gå automatisk videre etter 500 ms (kun én gang).
- **Timere:** flere parallelle; nedtelling fra veggklokke (`endsAt - Date.now()`), pip når ferdig; start-knapp deaktiveres mens en timer kjører.
- **Tastatur:** pil venstre/opp + backspace = forrige; pil høyre/ned + mellomrom = neste (mellomrom ignoreres når en kontroll er i fokus).
- **Lagret framdrift:** `localStorage`-nøkkel `etisk-mat:cook:<slug>` (`current`, `gathered`, `completed`); nullstilles ved «Start på nytt» og ved fullføring.
- **TTS:** «Les opp» leser gjeldende stegtekst (`nb-NO`), stopper ved av/avslutning.
- **Wake lock:** holder skjermen våken (best-effort).
- **Fullføring:** vis hilsen i 4 sekunder, naviger så til `/recipes`.
- **Inngang:** «Start veiledning»-knapp på oppskriftssiden (`recipes/[slug]`) → `/recipes/[slug]/cook`.

### Responsiv oppførsel
- Desktop: sentrert kolonne, fast timer-stripe i viewport, browsing-nav skjult.
- Telefon: fyller skjermen, scrollende innhold, timer-stripe som fast fotnote, header klarerer status-/dynamic island.

---

## Øvrige overflater (allerede i designsystemet)
Live-ingrediensvisning med næringstabell, ingrediensdetaljsider og det faktabaserte næringspanelet på oppskriftssiden finnes allerede i prototypens designsystem (komponentene `NutritionPanel`, `SourceRow`, `Chip`, `CaveatBox` m.fl.). Hold disse i samme tokens/stil — ingen Tailwind-emerald/gray.

---

## Filer i denne pakken
- `README.md` — dette dokumentet (selvforklarende spesifikasjon).
- `prototype/CookMode.jsx` — referanseimplementasjon av komponenten (logikk + markup). Speiler `CookingMode.tsx`-oppførselen; bruk som mal for klasser/struktur.
- `prototype/cook.css` — komplett, selvstendig stilark for veiledningsmodusen (tokens + `.emd-cook*` + mobil-variant). Lift verdiene herfra.
- `prototype/styles.css`, `prototype/desktop.css` — fullt designsystem-stilark (tokens og komponentstiler) for kontekst.
- `screenshots/` *(valgfritt — be om at de inkluderes)* — desktop + mobil i ulike tilstander.

## Slik kjører du prototypen
Åpne `Desktop.html` (desktop) eller `index.html` (mobil, i telefonramme) i prosjektet. Gå til en oppskrift → «Start veiledning».
