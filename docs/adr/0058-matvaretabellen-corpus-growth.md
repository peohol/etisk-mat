# ADR 0058: Matvaretabellen-korpuset vokser med oppskriftsimporten («åpne datakranen»)

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0013/0023 (Matvaretabellen-testimport), ADR 0056 (kanonisering), ADR 0057
  (bevisinnsamling), `docs/source-policy/reviews/matvaretabellen.md`, CLAUDE.md (eksterne tjenester)

## Kontekst

Bevisinnsamlingssteget (ADR 0057) viste at lasagne-kandidaten bare fikk ernæringsbelegg for 1 av
19 ingredienser: den kontrollerte Matvaretabellen-snapshoten dekket kun de 5 matvarene som
eksempeloppskriftene trengte. For at systemet skal kunne «leve sitt eget liv» – nye ingredienser
inn ⇒ ernæringsdata ut – må den godkjente ernæringskilden dekke ingrediensene som faktisk
importeres. Repo-eier ga eksplisitt klarsignal («åpne datakranen»).

## Beslutning

### 1. Korpuset utvides fra et fast testutvalg til et kuratert, voksende nærings­korpus

`packages/matvaretabellen` er ikke lenger «en 5-raders testfixture», men et **kuratert
Matvaretabellen-nærings­korpus som vokser** etter hvert som oppskriftsimporten trenger flere
ingredienser. Kvalitetsbaren er uendret: hver matvare er håndplukket i `INGREDIENT_SELECTION` med
`rationale` (basisvare framfor bearbeidet/merkevare), og snapshoten er fortsatt en **kontrollert**
delmengde – ALDRI en fullimport av hele tabellen (~6000 matvarer). Skjemattaket ble hevet fra 5 til
500 rader for å tillate vekst, men blokkere en utilsiktet fullimport.

Konkret er korpuset utvidet fra 5 til 22 matvarer med de 17 basisvarene lasagnen trenger (løk,
hvitløk, hermetiske tomater, tomatpuré, basilikum, salt, pepper, olivenolje, smør, hvetemel, melk,
parmesan, muskatnøtt, lasagneplater/tørr pasta, gulost, plantebasert middagsdeig, miso).

### 2. Kontrollert henting, ikke runtime-avhengighet

Dataene ble hentet ÉN gang fra det godkjente API-et (`foods.json`/`sources.json`) lokalt og lagt
inn som snapshot – samme mønster som den opprinnelige testimporten. Matvaretabellen-lisensen
tillater nettopp dette: «Bruk tillatt med kildeangivelse; mellomlagring tillatt». De 5 eksisterende
radene er BEVART byte-identisk (egen `retrievedAt` 2026-06-08); de 17 nye har `retrievedAt`
2026-06-13. Ingen live API-avhengighet i runtime; ingen nøkler.

### 3. Lasagne-kandidaten re-prosessert (oppdaterings-mønsteret, ADR 0052 steg 15)

Siden lasagnen ble kanonisert mot det gamle 5-matvare-korpuset, ble den **re-prosessert** mot det
utvidede korpuset: tilbakestilt til `deduped`, re-kanonisert (18 av 19 ingredienser matcher nå
Matvaretabellen i stedet for å bli nye utkast) og bevis-steget kjørt på nytt. Resultat: **18/19
ingredienser dekket** av godkjent ernæringskilde; eneste hull er **Vann** (per definisjon
energi-/næringsfritt – det finnes ingen oppføring med fullt næringssett, og det er riktig at det
forblir et hull).

## Konsekvenser

- Eksempel-seeden og web-appens faktagrunnlag (`factual-nutrition`) får nå 22 kildebelagte
  ingredienser i stedet for 5 – flere reelle, sporbare næringsdata. Test-tellere oppdatert
  tilsvarende (22 ingredienser, 198 bevis/attributter, 22 snapshots; eksempel-seed 23/25).
- Mekanismen fra ADR 0057 er nå «mettet» for ernæring på lasagnen: kranen er åpen.
- Miljø- og dyrevelferds-dimensjonene venter fortsatt på kildedata (egne snapshots/utdrag); da
  aktiveres KI-fagagent-grenen for de ustrukturerte kildene.
- Videre vekst er en gjentakelse av dette: legg matvaren i `INGREDIENT_SELECTION` med begrunnelse,
  kjør append-hentingen, og korpuset dekker neste oppskrift. På sikt kan en egen «utvid korpuset
  ved hull»-rutine gjøre dette automatisk når bevis-steget rapporterer hull (krever at hvert
  matvarevalg fortsatt er sporbart/reviewbart – derfor `rationale` per matvare).

## Alternativer vurdert

- **Live Matvaretabellen-API i runtime:** ville gitt full automatikk, men bryter «ingen ekstern
  runtime-avhengighet» og lisensens mellomlagrings-mønster. Snapshot beholdes som kilde til
  sannhet; et live-connector er en senere, egen beslutning.
- **Et eget korpus adskilt fra eksempel-fixturen:** unødvendig duplisering – det finnes ett
  Matvaretabellen-nærings­korpus, delt av eksempel-seeden, web-appen og pipelinen.
