# ADR 0073: Datainnhentingsagent for ernæring (Matvaretabellen)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0051 (kildepolicy/crawling), ADR 0055 (kilderegisteret), ADR 0058
  (kontrollert korpus-vekst), ADR 0060 (masse-faktatall fra porsjoner), ADR 0065 (review +
  publiseringsgate)

## Kontekst

Repo-eierens innsikt: når en ny oppskrift trenger en ingrediens vi ikke har næringsdata for, er
problemet at dataen **ikke er HENTET ennå** – ikke at den ikke finnes. Visjonen er at en kandidat
skal parses → ingredienser kanoniseres → manglende ingredienser opprettes → en agent henter
helse-/miljø-/dyrevelferdsdata for de nye → og FØRST da skåres retten.

Fram til nå vokste Matvaretabellen-korpuset bare via et offline byggeskript (`buildSnapshot.ts`, som
leser en lokalt nedlastet `foods.json`) sammen med den håndkuraterte `INGREDIENT_SELECTION`. Det
fantes ingen agent som kunne hente næringsdata for én ny ingrediens på forespørsel. Nye
oppskriftsingredienser ble derfor stående som «mangler data».

Dette er det første konkrete steget i datainnhentingsvisjonen: ernæring, fordi Matvaretabellen er den
eneste godkjente datakranen (ADR 0051/0055, kun `nutrition`) og gir mest løft raskest.

## Beslutning

### 1. Tynt nettverkslag, alt annet rent og offline

`api.ts` (`fetchFoodsCatalogue`) er det ENESTE laget som gjør et nettverkskall. Det henter den
godkjente `nb/foods.json` med identifiserende User-Agent, parser hver matvare lett (Zod, `passthrough`)
og hopper over ufullstendige oppføringer. Matching, mapping og snapshot-bygging er rene funksjoner
uten nettverk – testbare uten å treffe API-et. Kun strukturerte fakta; ingen prosa/bilder, ingen fri
crawling (ADR 0051).

### 2. Matcheren foretrekker råvaren og NEKTER å gjette

`matchFood.ts` scorer et ingrediensnavn mot katalogen: eksakt navn (100) > basisnavn før komma (80) >
prefiks (35) > søkeord (30) > delstreng (8), pluss bonus for «rå» (+25) og «norsk» (+4) og straff for
bearbeidede/sammensatte navn (barnemat, kokt, bakt, saus, «… og …» …). `bestAutoMatch` auto-henter
KUN ved et tydelig basisvare-treff (score ≥ 80) med klar margin (≥ 15) til nest beste; ellers listes
kandidatene og operatøren må oppgi `--food-id`. Mappingen (matvarekode → ingrediens) er
kvalitetsgaten – akkurat som den håndkuraterte `INGREDIENT_SELECTION`.

### 3. Mapper gjenbruker snapshot-kontrakten

`acquireFood.ts` bygger en validert `SnapshotRow` (behold kun de mappede konstituentene, sortert;
valider mot `RawFood`; beregn reproduserbar `snapshotHash`; ta med porsjonsmål for masse­oppløsning,
ADR 0060) og et forslag til `IngredientSelection`. Kategori utledes best-effort fra hovedmatvaregruppen
(defaulter til «annet» – krever da manuelt `--category`), og slug translittererer æ/ø/å.

### 4. CLI som utvider det committede korpuset

```
pnpm --filter @etisk-mat/matvaretabellen acquire -- --name "Squash" [--food-id 06.085] \
  [--category grønnsak] [--dry-run]
```

Skriptet henter live, matcher, hopper over matvarer som alt er i korpuset, bygger rad + mapping og
føyer dem til `fixtures/matvaretabellen-test-snapshot.json` + `fixtures/acquired-selection.json`.
Hele `Snapshot` re-valideres (inkludert maks-taket som hindrer en utilsiktet fullimport). Begge
fixtures committes.

Introduserer raden en Matvaretabellen-kildekode som ikke alt er i `_meta.sourceCodes`, henter
skriptet beskrivelsen fra det godkjente `sources.json` og legger den til – ellers ville
admin-review-visningen mistet provenansen for de næringsverdiene. Mangler en ny kode beskrivelse,
AVBRYTES innhentingen i stedet for å skrive en rad med ubeskrevet kilde (Codex P2). En test
håndhever invarianten: hver kildekode brukt i hver rad har en beskrivelse i `_meta.sourceCodes`.

### 5. Importen slår sammen kuratert + auto-hentet

`mapFood.ts` bygger nå mappingen fra `INGREDIENT_SELECTION` ∪ `ACQUIRED_SELECTION` (sistnevnte lastes
og valideres fra `acquired-selection.json`). Auto-hentede ingredienser får status `needs_review`, er
ikke eksempeldata og kan aldri auto-`published` – mappingen går fortsatt gjennom review (ADR 0065).

### Hvorfor snapshot + commit, ikke live runtime-henting

Skåringen forblir fullstendig offline og reproduserbar (ingen API-avhengighet i web-/worker-runtime,
ADR 0058). Provenansen ligger i den committede `snapshotHash`-en. Live-henting skjer KUN i den
kontrollerte CLI-en.

## Konsekvenser

- Første agent-hentede ingrediens: **squash** (matvarekode 06.085, `ing-mvt-squash`), hentet live som
  bevis på at hele kjeden virker og som et lite frø i korpuset.
- Seed-/tellings-testene avleder nå korpus-tellingene fra selve importen, slik at en vanlig
  innhenting ikke knekker CI ved hver nye ingrediens. Det strukturelle (9 enheter per ingrediens,
  1:1 bevis↔attributt) testes fortsatt eksplisitt.
- To reelle feil ble funnet ved å faktisk kjøre agenten og er fikset: (a) `/\brå\b/` traff aldri,
  fordi «å» ikke er et `\w`-tegn – byttet til token-sjekk; (b) `inferCategory` brukte `slice(0, 2)`,
  men live-API-et oppgir gruppen en-sifret («6.2», ikke «06») – nå normaliseres og null-paddes tallet
  før første punktum.
- `buildSnapshot.ts` bygger fortsatt KUN den kuraterte basisen; auto-hentede rader er additive (kjør
  innhentingen på nytt hvis basisen bygges om). Akseptabelt for et sjelden brukt vedlikeholdsskript.
- Naturlige utvidelser: tilsvarende innhentingsagenter for miljø, dyrevelferd og pris (andre godkjente
  kilder); koble innhentingen inn i pipelinens kanonisering→bevis-steg så en kandidat utløser
  innhenting automatisk; en worker-/automatisert variant når Console/automatisering tas i bruk.
- Fortsatt KUN `nutrition`, fortsatt én godkjent kilde, fortsatt ingen fri crawling (ADR 0051).
