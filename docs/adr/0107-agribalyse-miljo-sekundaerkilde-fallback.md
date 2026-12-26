# ADR 0107: AGRIBALYSE som sekundærkilde-fallback for miljøskår

- Status: Akseptert
- Dato: 2026-06-26
- Relatert: ADR 0033 (`environment@1.0.0`), ADR 0042 (AGRIBALYSE-økotoksisitet), ADR 0069 (delt
  impact-bevis i pipeline), ADR 0074 (P&N miljø-innhenting), ADR 0096 (databærende delskårer),
  `docs/scoring/environment-1.0.0.md`

## Kontekst

Hovedkilden for miljø er **Poore & Nemecek (2018)** (ADR 0074). P&N har grove produktkategorier og
mangler en forsvarlig kategori for en del av Matvaretabellen-korpuset: **avokado, oliven, paprika,
jalapeño, koriander, sukker, eplesidereddik, hvitløkspulver, bakepulver, natron, majones, chilisaus**.
Disse fikk derfor INGEN miljøbevis → `environment@1.1.0` returnerte bare en gulv-verdi (1/100,
confidence 0) som ikke vises. Symptomet repo-eier meldte: «avokado mangler miljøskår».

`AGRIBALYSE v3.2` er allerede en godkjent kilde (`src-agribalyse`, Etalab Open License) og brukes for
økotoksisitet (ADR 0042). Den samme filen («Synthese», EF 3.1) har full LCA per produkt – inkludert
varer P&N ikke dekker (f.eks. «Avocat, pulpe, cru»).

## Beslutning

1. **AGRIBALYSE blir sekundærkilde-fallback for miljø**, KUN for ingredienser uten P&N-mapping. Vi
   henter de tre EF 3.1-indikatorene med enheter direkte forenlige med formelens per-kg-delskårer:
   - Klimagass (kg CO2e/kg) → `kg_co2e`
   - Ferskvanns-økotoksisitet (CTUe/kg) → `ctue_ecotox`
   - Knapphetsvektet vann (m³ deprived/kg, AWARE) → `l_water_scarcity` (×1000: m³ → liter)
2. **Arealbruk, forsuring og eutrofiering utelates bevisst.** AGRIBALYSE EF-enheter (`Pt`, `mol H+`,
   `kg P/N`) matcher IKKE formelens `m2_land`/`g_so2e`/`g_po4e`, og en konvertering ville ikke vært
   gyldig. Ærlig hull framfor feil enhet.
3. **Deterministisk datalag (prinsipp #9).** Verdiene leses fra et committet, verifisert snapshot
   `packages/impact/src/fixtures/agribalyse-lca-fallback.json`, uttrukket av
   `scripts/extract-agribalyse-fallback.py` (provenansgate med fasitverdier + `contentHash`). Ingen
   LLM-produserte tall, ingen nettverk i runtime.
4. **Fallback er KUN fallback (invariant).** En ingrediens med P&N-mapping skal aldri også ha
   AGRIBALYSE-fallback – ellers ville klima/vann telt to ganger fra ulike metodikker (scenario-sprik).
   Håndheves ved innlasting i `packages/impact/src/index.ts`.
5. **Lavere confidence (0.5)** enn P&N (0.8) og AGRIBALYSE-økotoksisitet (0.7): sekundærkilde + ofte
   proxy-produkt (chilisaus → harissa, oliven → fylte grønne oliven) + fransk/EU produksjonskontekst.
   Proxy-valg er begrunnet i `rationale` per mapping.
6. **Ingen versjonsbump** av `environment@1.1.0` – struktur/vekter/avbildninger er uendret; dette er
   et nytt datalag som mater eksisterende delskårer.

## Fremtidig dekning

- En **fremtidsvakt** (`apps/web/src/data/environment-coverage.test.ts`) sjekker at hver
  korpus-ingrediens som FAKTISK BRUKES i en publisert oppskrift, og som ikke er et dokumentert
  miljø-hull (salt/krydder/urter/smør/vann), får en miljøskår med faktisk bevis. Avgrenset til den
  brukervendte flaten (publiserte oppskrifter, som alt har passert fullstendighets-gaten) for å fange
  den reelle defekten uten å blokkere den inkrementelle innhentingen (næring før miljø).
- **Oppdatert av [ADR 20261226-r8cf](20261226-r8cf-agentene-velger-klimarad-og-naeringsmatch-og-koden-setter-ta.md):**
  agentene velger nå AGRIBALYSE-rader selv med `environment_candidates`. Koblingen i kode under brukes bare
  for ingredienser i korpuset.
- **Arbeidsflyt for nye hull:** legg ingrediensen til `AGRIBALYSE_FALLBACK_SELECTION` (eller den
  auto-hentede `acquired-agribalyse-fallback.json`) med et AGRIBALYSE-produktnavn, kjør
  `python3 packages/impact/scripts/extract-agribalyse-fallback.py` for å regenerere det verifiserte
  snapshotet, og commit. Pipelinen plukker opp utvidelsen automatisk via
  `pipelineEnvironmentEvidenceByIngredientId`.

## Konsekvenser

- 12 korpus-ingredienser går fra «ingen miljøskår» til en reell skår (avokado: 63/100, confidence
  0,25 – klima + vann + økotoksisitet, 45 av 90 vektpoeng dekket).
- Metodemiks i en oppskrift (de fleste varer fra P&N, noen fra AGRIBALYSE) er en bevisst konsekvens av
  fallback; den er notert per bevis (`notes`) og demper confidence.
- AGRIBALYSE er fransk/EU-kontekst; norsk overførbarhet er notert som forbehold per bevis (som ADR
  0042). Ingen ny kildegodkjenning kreves – samme godkjente fil og lisens som ADR 0042.
