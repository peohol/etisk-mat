# ADR 0128: Vann som korpus-ingrediens + miso i gram → Lasagne får kcal-skalering

- Status: Akseptert
- Dato: 2026-06-29
- Relaterte: `packages/matvaretabellen/src/fixtures/` (snapshot + acquired-selection),
  `data/pipeline/recipes/recipe-lasagne-etisk-mat.json`. Bygger på ADR 0125 (kcal-skalering),
  0073 (auto-innhenting) og 0127 (FAO-tetthet). CLAUDE.md-prinsipp 9 (deterministiske tall) + 2
  (kun godkjente kilder) + 1 (provenance).

## Kontekst

Lasagne var den siste publiserte oppskriften uten kcal-skalering. To EKTE datahull blokkerte den:

1. **Vann (200 ml)** var en pipeline-utkast-ingrediens (`ing-vann`) helt uten data: ingen tetthet (ml
   kunne ikke veies) og – avgjørende – ingen næring. Selv om massen kunne løses, har vann da ingen
   kcal-bevis, og energidekningen etter masse (ADR 0125) falt under terskelen (vann er ~12 % av rettens
   masse), så skalering ble nektet. Vann er ikke 0-dekket – det ER 0 kcal, men det må være KILDEBELAGT.
2. **Miso (4 ss)** målt i volum; miso-paste mangler tetthet i alle godkjente kilder (ADR 0127).

## Beslutning

**Vann hentes inn fra Matvaretabellen** («Vann, drikkevann», matvarekode 13.033) som en ordentlig
korpus-ingrediens (`ing-mvt-vann`) via auto-innhentingen (ADR 0073). Matvaren gir BÅDE 0-kcal-næring
(0 kcal/0 kJ + alle makroer 0) OG tetthet 1,0 g/ml (1 dl = 100 g). Lasagnens vann-linje re-nøkles fra
utkastet `ing-vann` til `ing-mvt-vann`; det ubrukte utkastet (`ing-vann` ble kun referert av denne
oppskriften) slettes. Resultat: vann-linjen løses til masse OG teller som energidekket (0 kcal er et
ekte kildebelagt tall), så dekningen kommer over terskelen.

**Miso-linjen skrives om til et veid grammål** (4 ss ≈ 70 g; repo-eier-valg, ADR 0127): miso-paste har
ingen tetthet i en godkjent kilde, så en ml-linje kan ikke veies. Som gram løses massen direkte.

Begge gjør at **Lasagne får kcal-skalering** (anslag).

## Hvorfor dette er kildebelagt (prinsipp 9)

Vann-ingrediensen er en standard Matvaretabellen-import (samme flyt som alle andre korpus-ingredienser):
hver næringsverdi får `EvidenceItem` + `AttributeProvenance` mot `src-matvaretabellen`, og tettheten
utledes av dl-porsjonen (ADR 0060). Ingen LLM-produserte tall. Miso-grammålet er recipe-DATA (mengden i
oppskriften), ikke et deterministisk skåringsfaktum.

## Konsekvenser

- Snapshotet vokser med én rad (13.033); `acquired-selection.json` med én oppføring (kategori «annet»,
  bør reviewes som de andre auto-hentede). Vann har nå riktig masse og 0-kcal-næring overalt det brukes.
- Merknad: «Vann, drikkevann» har i live-API-et noen porsjoner med tom `portionUnit` (glass stort/lite);
  disse er utelatt ved innhenting (ubrukelige uten enhet). dl-porsjonen (tetthet) og glass (stk) beholdes.
- Alle publiserte oppskrifter med tilstrekkelig energidata får nå kcal-skalering (Fase 8-målet nådd for
  dagens korpus). Kajennepepper → «Chilipulver» (06.152) gjenstår som en ren gram-nøyaktighetsforbedring.
