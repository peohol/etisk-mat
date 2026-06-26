# ADR 0107: Kostråd-drevet matgruppe-komponent i helseskåren (FORSLAG)

- Status: **Foreslått** (avventer repo-eier-beslutning – ingen kode endrer skår ennå)
- Dato: 2026-06-26
- Relaterte: ADR 0077 (Helsedir-innhenting, `src-helsedir-kostrad`), ADR 0106 (kalibrerings-provenans),
  ADR 0100/0101 (health@1.2.x), ADR 0096 (re-skoping – fjernet matgruppe-utfallsdelskåren),
  forslag `docs/scoring/proposals/08-kostrad-matgruppe-helsekomponent.md`,
  CLAUDE.md-prinsipp 1 (provenance), 4 (versjonerte formler), 8 (aggregering fra grunndata),
  9 (deterministiske tall – aldri LLM-fabrikkert)

## Kontekst

Helseskåren (`health@1.2.1`) er ren nutrient profiling: den vurderer nærings­sammensetning, ikke
hvilken **matgruppe** en ingrediens tilhører. Helsedirektoratets kostråd er derimot matvarebaserte
(mer grønnsaker/frukt/bær, fullkorn, fisk, belgvekster, nøtter; mindre rødt/bearbeidet kjøtt, salt,
sukker). Den opprinnelige matgruppe-delskåren («Utfallsdata for matgruppen», vekt 20) ble fjernet i
ADR 0096 fordi det manglet en egnet, kildebelagt datakilde.

Etter ADR 0077 er den kilden nå **godkjent og åpnet** (`src-helsedir-kostrad`), og ADR 0106 gjorde
helse-kalibreringen sporbar. Det committede snapshotet er en metodikk-/provenansmanifest på
dokumentnivå – ikke selve kostråd-tallene; de kvantitative ankrene er eksternt sitert og bør committes
som eget, versjonert anker-datasett før kalibrering (se forslag 08, faseplan steg 1). Dermed kan
matgruppe-signalet gjeninnføres – nå med en godkjent kilde.

## Beslutning som foreslås

Innføre en NY, versjonert delkomponent **`health@1.3.0`** (+ `health-recipe@1.3.0`) som legger et
**matgruppe-justeringssignal** oppå nutrient-profilen, forankret i kostrådene:

- **Retning** per matgruppe (oppmuntres/begrenses) leses direkte av kostrådene (kildebelagt).
- **Størrelse** (vekter/terskler) avledes fra kostrådenes kvantitative mål (≥ 500 g grønt/dag;
  inntil 350 g rødt kjøtt/uke; 300–450 g fisk/uke; minst 90 g fullkorn/dag; < 10 E% tilsatt sukker;
  ≤ 5 g salt/dag – 2024-oppdaterte tall), oversatt til måltids-/100 g-nivå og sanity-sjekket mot
  Matvaretabellen-korpuset – på
  samme måte som `health@1.2.1` forankret sammensetnings­tersklene (ADR 0101). **Ingen vekt fabrikkeres.**
- Komponenten legges i det reserverte D-slottet (ADR 0100), aggregeres massevektet på oppskriftsnivå
  (prinsipp 8), holdes ortogonal til sammensetnings­modellen for å unngå dobbelttelling, og kobles inn
  i kalibrerings-provenansen (ADR 0106).

Detaljert design, kvantitative ankre med kilder, risikoer og åpne spørsmål: se forslag 08.

## Hvorfor en ADR i «Foreslått»-status

Vektene og tersklene i en helse-skåringsformel er **repo-eiers (legens) faglige beslutning** – det er
nettopp den «modellbeslutningen» ADR 0077 holdt åpen. Denne ADR-en dokumenterer veivalget og rammene
(kildeforankring, ingen fabrikkering, versjonering, ortogonalitet), men **ingen kode endrer publiserte
skår** før repo-eier har svart på de åpne spørsmålene i forslag 08. Ved godkjenning oppdateres status
til «Akseptert», formelen versjoneres i `versions.ts`, og en endelig `docs/scoring/health-1.3.0.md`
opprettes.

## Konsekvenser (hvis godkjent)

- Helseskåren får endelig en kildebelagt matvarebasert dimensjon i tillegg til næringssammensetning –
  tettere på hvordan kostrådene faktisk er formulert.
- Krever to kuraterte datasett med provenans (fullkorn-flagg, bearbeidet-flagg) før `published`.
- Publiserte helse-/etikk-skår vil endres (matgruppe-signalet er nytt) – håndteres som en ordinær
  versjonsbump med re-skåring (ADR 0068), slik `health@1.2.1` ble.

## Hvis forslaget forkastes

Helseskåren forblir ren nutrient profiling. Det committede kostråd-snapshotet (ADR 0077) og
kalibrerings-provenansen (ADR 0106) består uansett som sporbart faglig grunnlag; D-slottet forblir
reservert.
