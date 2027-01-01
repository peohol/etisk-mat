# ADR 0102: «% av anbefalt daglig inntak» i næringsvisningen + per-100-g-veksling

- Status: Akseptert
- Dato: 2026-06-24
- Relaterte: ADR 0021 (faktabaserte per-porsjon-mengder), ADR 0100/0101 (health@1.2.x, NNR 2023-grunnlag),
  ADR 0058 (kontrollert Matvaretabellen-utvidelse), CLAUDE.md-prinsipp 9 (deterministiske tall)

## Kontekst

Næringstabellene viste bare ABSOLUTTE verdier: oppskriftens «Næring per porsjon» og ingrediensens
«Næringsinnhold per 100 g». Repo-eier (lege) ønsket at hver næringsrad i tillegg viser **hvor stor
andel av det anbefalte daglige inntaket** verdien utgjør, med Matvaretabellens kategori
«Generell (18–70 år)» som referanse i første omgang – men slik at systemet senere kan la brukeren
velge **alle** Matvaretabellens kategorier (alder/kjønn/livsfase). Oppskriftene skulle dessuten la
brukeren veksle mellom «Næringsinnhold per porsjon» og «Næringsinnhold per 100 g» med samme
faneknapp-system som Logg inn/Ny konto-modulen.

Matvaretabellens «anbefalt inntak» bygger på Helsedirektoratets «Referanseverdier for energi og
næringsstoffer» (Nordic Nutrition Recommendations 2023). API-et (`nutrients.json`) bærer IKKE selve
referanseverdiene – de presenteres kun i nettsiden – så verdiene må transkriberes fra kilden, slik vi
allerede gjør for annen referansedata (miljø/velferd).

## Beslutning

### 1. Versjonert, multi-kategori referansedatasett (`packages/scoring/src/referenceIntake.ts`)

Referanseverdiene er **deterministisk referansedata** (transkribert fra kilde, aldri produsert av en
LLM – prinsipp 9), organisert som en LISTE av kategorier fra start:

```ts
interface ReferenceIntakeCategory {
  id: string;            // "general-18-70"
  label: string;         // "Generell (18–70 år)"
  referenceEnergyKcal: number;
  values: Partial<Record<EvidenceValueUnit, NutrientReferenceValue>>;
}
```

`NutrientReferenceValue` bærer `amount`, `kind` (`RI`/`AI`/`max`/`energy`/`interval`) og en valgfri
`note`. Nøklene er domenets `EvidenceValueUnit`, så de matcher enhetene næringsradene allerede er
bygget med. I v1 er kun «Generell (18–70 år)» fylt ut, og den er DEFAULT. **Nye kategorier legges til
ved å føye en `ReferenceIntakeCategory` til lista** – konsumentene tar kategorien som parameter, så
ingen kodeendring kreves når flere kategorier kommer.

Ren funksjon `percentOfReferenceIntake(unit, amount, category)` gir andelen (eller `null` når
kategorien mangler en referanse for enheten – da vises ingen prosent), og `formatReferencePercent`
formaterer som «25 %» (heltall; «<1 %» for en liten, men positiv andel; aldri et villedende «0 %»).

### 2. Hvilke næringsstoff som får prosent

- **Energi + makroer + mikronæring** får prosent når kategorien har en referanse. Makroer oppgitt som
  energiprosent-intervall (fett/karbo/protein) eller øvre grense (mettet fett, tilsatt sukker, salt) er
  regnet om til gram ved kategoriens referanse-energinivå (2250 kcal for voksne). For grense-stoffene
  leses prosenten som «andel av øvre grense», markert via `kind`/`note`.
- **TOTALT sukker** (`g_total_sugar`/`g_sugar`) måles mot **EU-referanseinntaket for sukker** (90 g/dag,
  Forordning (EF) 1169/2011) – den daglige referansen for sukker som brukes på matvareetiketter,
  uavhengig av om sukkeret er naturlig eller tilsatt (det er totalen som teller). **TILSATT** sukker
  (`g_added_sugar`) beholder den strammere NNR-grensen (<10 E%) for matvarer som har et eget tall for
  det. (Tidligere fikk totalt sukker ingen prosent; endret etter repo-eier-tilbakemelding.)

### 3. Visning

- Delt UI: `NutritionPanel` (og ingrediens-tabellen) viser prosenten svakt til høyre for den absolutte
  verdien (`.em-nutri__v`/`.em-nutri__pct`), med en liten bunntekst som forklarer hvilken kategori og
  kilde (Helsedirektoratet/NNR 2023) prosentene gjelder.
- **Oppskrifter:** kortet heter nå «Næringsinnhold», med faneknapp-veksling (samme `em-flaps`-system
  som Logg inn/Ny konto) mellom **«Per porsjon»** og **«Per 100 g»**. Per-porsjon bruker de avrundede,
  kcal-/porsjons-skalerte mengdene (som før); per-100-g er rettens iboende sammensetning (total mengde
  ÷ total løst masse × 100), uavhengig av porsjonsvalg/kcal-mål. Begge moduser viser % av anbefalt
  inntak fra samme referanse.
- **Ingredienser:** «Næringsinnhold per 100 g» får samme prosentkolonne (ingen veksling – per 100 g er
  allerede ingrediensens basis).

## Konsekvenser

- Brukeren ser umiddelbart hvor mye en porsjon/100 g dekker av et døgnbehov, ved siden av de faktiske
  tallene. Ingen ny runtime-nettverksavhengighet – referansene er innbakte, versjonerte konstanter.
- **Forbehold:** referanseverdiene er manuelt transkribert (moderat sikkerhet, bør verifiseres mot
  kilden). NNR/Helsedir oppgir ikke ett tall per kategori for energi eller for kjønnsdelte
  mikronæringsstoffer; «Generell (18–70 år)» bruker derfor et dokumentert referansenivå (2250 kcal) og
  kjønnssnitt (begge tall i `note`). Dette er ikke en validert ernæringsmedisinsk fasit, men en
  forklarbar pekepinn.
- **Gjenstår:** kategorivelger i UI (datalaget er klart), de øvrige Matvaretabellen-kategoriene
  (barn/gravide/ammende/aldersgrupper), og en eventuell verifisering/utvidelse av referansetallene mot
  Mattilsynet/Helsedirektoratet. Verdiene bør oppdateres dersom NNR/Helsedir endrer dem.

## Addendum 2026-06-25 (repo-eier-tilbakemelding: avrunding, tekst, kildemerking)

- **Avrunding til «to gjeldende siffer».** Både de absolutte næringstallene og prosentene rundes nå med
  samme regel som ingredienslisten (`roundToSignificantDigits`/`fmtQty`): f.eks. `4,2` / `35` / `1100`.
  Tidligere viste makroer/mikronæring 1–2 desimaler og prosentene var heltall (`Math.round`).
  `formatReferencePercent` runder nå til to gjeldende siffer med norsk desimalkomma (små andeler får
  desimal, f.eks. «4,2 %»; «<1 %» og «0 %»-spesialtilfellene beholdes). Helse-/skåringsformlene er
  uendret – dette er ren visningsformatering.
- **Tekst under tabellen fjernet.** Den lange bunnteksten «% av anbefalt daglig inntak for Generell
  (18–70 år). Kilde: Helsedirektoratet/NNR 2023 (sukker: EU-referanseinntak).» og oppskriftens
  «per porsjon/per 100 g av retten»-etikett er fjernet (faneknappene «Per porsjon»/«Per 100 g» sier
  allerede hvilken basis som vises). I stedet står en kort undertittel under overskriften:
  **«(absolutt mengde og % av anbefalt daglig inntak)»** (litt mindre skrift), på både oppskrifts- og
  ingrediensvisningen.
- **Kildemerking.** «% av anbefalt daglig inntak» bygger på Helsedirektoratets «Referanseverdier for
  energi og næringsstoffer» (NNR 2023). Den er nå en egen kilde i registeret
  (`src-helsedir-referanseverdier`, `nutrition`-dimensjon) som vises i «Næringsinnhold»-gruppen på
  /kilder sammen med Matvaretabellen, og som et eget kildemerke nederst i næringstabellen (ved siden av
  Matvaretabellen) når prosentene vises. NLOD krever denne attribusjonen.

## Tillegg 2027-01-01: vitamin A i RE og ny saltgrense ([#846](https://github.com/peohol/etisk-mat/issues/846))

- Vitamin A vises i RE, enheten referansen er oppgitt i. Før ble innhold i RAE delt på en referanse i RE. RE kan ikke
  regnes ut fra RAE, så tallet hentes fra Matvaretabellen. Næringsradene i databasen endres aldri, så rader hentet før i
  dag får RE fra en egen tabell i repoet, laget av `acquire-vitamin-a`. Nye rader har begge tallene.
- Mangler RE (varer fra USDA), vises ingen prosent, og vitamin A for retten er en delsum.
- Saltgrensen er 5,75 g per dag, ikke 5 g.
- Helseskåren er ikke endret. Den bruker fortsatt RAE og et salttrekk satt ut fra 5 g. Å endre den er et metodevalg.
