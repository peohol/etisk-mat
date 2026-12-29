# ADR 0052: Agentpipeline for oppskrifter – statusmaskin, roller og gater

- Status: Akseptert (rolleskissen er repo-eiers, revidert og vedtatt 2026-06-12; crawler-steget er
  i tillegg gatet på ADR 0051)
- Dato: 2026-06-12
- Relatert: ADR 0030 (agent-kjøringslag), ADR 0050 (Anthropic-adapter), ADR 0022 (publiserbarhets-
  gate), ADR 0034/0035/0037 (skåringsformler), ADR 0026/0027 (RecipeStep/utstyr), ADR 0051
  (kildepolicy for crawling), `docs/scoring/principles.md`

> Endret 29.12.2026: kravene om merkede beholdere og alle forberedelser først er erstattet av
> [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md).

## Kontekst

Repo-eier har beskrevet et sett agenter med klart definerte roller som sekvensielt skal ta en
oppskrift fra funn på nett til publisert, skåret og forklart – med mål om at systemet på sikt
oppdateres, skaleres og vedlikeholdes 100 % automatisk. Mye av fundamentet finnes allerede som
frakoblede agenter og deterministiske gater. Denne ADR-en vedtar helheten: stadiene, rollene,
hva som er KI og hva som er kode, og rekkefølgegarantien.

## Beslutning

### 1. Kandidat-statusmaskin (rekkefølgegaranti)

Hver oppskriftskandidat har én status, og hvert pipelinesteg er den eneste komponenten som kan
flytte kandidaten til neste status. En agent starter aldri før forrige status er satt – det gir
sekvensiell kjøring uten skjøre kjeder, og gjør hvert steg idempotent og gjenopptakbart.

```
discovered → fetched → prefiltered → extracted → standardized → parsed
  → deduped → canonicalized → evidence_gathered → scored
  → (rejected | explained) → equipped → reviewed → (published | needs_review | rejected)
```

- Hvert steg produserer en `ProvenanceRun` (modell, promptversjon, input-/outputHash) og validert
  output mot domeneskjema (`runAgent`, ADR 0030). Feilet/ugyldig output stopper kandidaten i
  gjeldende status med `failed`/`needs_review`-kjøring – aldri delvis fremdrift.
- Fagagentene (steg 9) er innbyrdes uavhengige og kan kjøres parallelt INNENFOR sitt steg;
  rekkefølgegarantien gjelder mellom stegene.
- Kandidatene lagres i en egen tabell (`recipe_candidates`) med status, kilde-snapshot-referanser
  og sist kjørte steg (domeneutvidelse, se Konsekvenser).

### 2. Roller: hva som er KI-agent og hva som er deterministisk kode

| # | Steg | Type | Status i repoet |
|---|------|------|-----------------|
| 1 | **Kilde-oppdagelse** – foreslår domener for godkjenning | KI | Finnes (`searchSources` + deterministisk allowlist) |
| 2 | **Crawler/henter** – henter kandidat-URL-er fra godkjente domener, robots-bevisst, snapshot + fingeravtrykk | **Kode** | Ny; gatet på ADR 0051 |
| 3 | **Dedup-forfilter** – URL-/tittel-fingeravtrykk mot korpus og forkastningsarkiv | **Kode** | Ny |
| 4 | **Ekstraksjon** – råkilde → strukturert JSON på kildespråket (tittel, ingredienslinjer, trinn, tider, porsjoner, kategori, språk, kilde). Ingen fri prosa | KI | Ny prompt (splittes ut av dagens standardisering) |
| 5 | **Oversettelse/standardisering** – bokmål, tillatte enheter, stilguide (eget dokument), fjerner kulturell variasjon | KI | Finnes (`recipe-standardization@0.2.0`); stilguide mangler |
| 6 | **Ingrediensparsing** – fritekstlinje → mengde, enhet, kanonisk kandidat, form/tilstand, valgfrihet, garnityrstatus | KI | Utvidelse (krever nye felter på `RecipeIngredient`) |
| 7 | **Semantisk dedup** – «samme rett?» mot eksisterende korpus (navn/synonymer, ingrediensoverlapp, format). LAV terskel for forkastning: heller færre, unike oppskrifter | KI | Ny (`recipe-dedup`-prompt); kandidater hentes via ingrediens-/navneoverlapp (embeddings senere) |
| 8 | **Kanonisering** – synonymer/aliaser/kategorier; ALDRI automatisk merge under `MIN_MERGE_CONFIDENCE` (0.7) | KI | Finnes (`canonicalizeIngredient`) |
| 9 | **Fagagenter** – ernæring, miljø, dyrevelferd. Kun kilder godkjent for egen dimensjon (håndheves deterministisk av `assessEvidenceSourceApproval`); leverer `EvidenceItem` med verdi/range, enhet, kilde og confidence | KI | Delvis (datamodell + kildegate finnes; agentene instansieres fra `evidence-gathering`-prompten) |
| 10 | **Skåring** – versjonerte formler (`health/environment/welfare/ethics@1.0.0`, `*-recipe@1.0.0`) | **Kode** | Finnes. Bevisst IKKE KI: sterkere garanti enn «agenten får ikke hente kilder» |
| 11 | **Forkastningsgate** – etikk-skår < `MIN_ETHICS_SCORE` (10/100, versjonert konstant) → `rejected` + arkiv. Kritiske velferdsflagg (`ethicsVetoes`) → manuell vurdering (eksisterende gate) | **Kode** | Ny terskel + arkivtabell `rejected_candidates` (kilde-URL-hash, grunn, **formelversjon**) |
| 12 | **Forklaring** – kort + teknisk forklaring av skårene (kreves av publiserings-gaten) | KI | Finnes (`generateExplanation`) |
| 13 | **Utstyrsagent** – utleder utstyrsliste, skriver om tilberedingstrinnene med utstyrsreferanser, etter beholder-regelsettet (under) | KI | Delvis (`guided-step-generation@0.1.0`); regelsettet kodifiseres i promptversjonen |
| 14 | **Skeptiker + publiserings-gate** – KI-skeptikeren finner røde flagg; den deterministiske gaten (`evaluatePublication`: kilde, ikke eksempeldata, confidence ≥ 0.6, ingen åpne røde flagg, begge forklaringer) tar selve avgjørelsen. Publisering = deterministisk statusendring | KI + **Kode** | Finnes (`runSkepticReview` + `evaluatePublication` + livssyklus-/vetogate) |
| 15 | **Oppdateringsagent** – ved nye kilder eller ny formelversjon: vurderer diff og sender berørte oppskrifter tilbake til riktig status, så fag-, skårings-, forkastnings- og forklaringssteget kjøres på nytt. Kan re-åpne arkiverte forkastninger ved major formelendring (derfor lagrer arkivet formelversjon) | KI | Finnes (`runMonitorReview`; får ikke endre skårer selv) |

### 3. Beholder-regelsettet for utstyrsagenten (v1, repo-eiers regler kodifisert)

- **R1:** Alle ingredienser som ikke brukes umiddelbart, får en mellomlagringsbeholder (bolle,
  boks med lokk, målebeger, glass e.l.).
- **R2:** Kuttede grønnsaker → beholder. Oppmålt krydder → små beholdere. Oppmålte væsker →
  målebeger/glass.
- **R3:** Ingredienser som tilsettes på ULIKE trinn, blandes aldri i samme beholder.
- **R4:** Ingredienser som tilsettes samtidig, kan dele beholder – med forbeholdene R5–R7.
- **R5:** Tørt og vått aldri i samme beholder, med mindre oppskriften eksplisitt blander dem.
- **R6:** Krydder kan kun deles med annet krydder som tilsettes samtidig; aldri med ikke-krydder.
- **R7:** Væsker kan kun deles med andre væsker som tilsettes samtidig.
- **R8:** Utstyrslisten legges inn i oppskriften, og tilberedingstrinnene omskrives slik at det
  fremgår hvilket utstyr som brukes når.
- **R9:** Agenten antar standard kjøkkenutstyr og skal ikke innføre spesialutstyr uten grunnlag i
  trinnene.
- **R10 (tillegg fra repo-eier 2026-06-12):** Implisitt utstyr UTLEDES fra handlingene selv når
  oppskriften ikke nevner det: kutting/hakking → kniv + skjærefjøl; koking → kjele/gryte; steking
  → stekepanne (i ovn: stekebrett/ildfast form); skylling → dørslag eller bolle; koking der
  kokevannet helles av (pasta, poteter, linser) → dørslag; veiing → kjøkkenvekt; oppmåling →
  målebeger/måleskjeer; riving → rivjern; visping → visp; røring → sleiv/slikkepott; mosing →
  stamper. Samme prinsipp gjelder for lignende handlinger som ikke er listet.
- **R11 (tillegg fra repo-eier 2026-06-15):** Beholderbruken skal stå EKSPLISITT i selve
  oppskriftsteksten (`RecipeStep.text`), ikke bare på utstyrslisten – det er hovedpoenget med
  forberedelsesstegene. Hvert forberedelsessteg avsluttes med hvor det klargjorte havner, med
  navngitt beholder («Hakk løken og ha den i en bolle.», «hakk hvitløk og ingefær og ha dem i en
  felles bolle.», «mål opp krydderne i en egen liten skål.»); tilberedingstrinnene henter eksplisitt
  fra de navngitte beholderne. MOTSATT skal selvforklarende standardredskap (kniv/skjærefjøl,
  panne/stekespade) IKKE skrives inn i teksten – det er åpenbart og hører kun hjemme på utstyrslisten
  (R10). Mise en place i beholdere er nettopp det folk flest hopper over og som appen skal lære dem,
  derfor er den alltid eksplisitt i trinnteksten.

### 4. Opptrapping til 100 % automatikk

- **Fase A (nå):** gaten publiserer ingenting selv – alt som passerer ender i `needs_review`, og
  repo-eier godkjenner manuelt.
- **Fase B:** når skeptiker + gater har vist seg pålitelige over en definert mengde (~50
  oppskrifter med stikkprøver), aktiveres autopublisering for kandidater uten forbehold.
- **Fase C:** full automatikk inkl. oppdateringsagent på tidsplan (Routine/Inngest).

### 5. Orkestrering og modellvalg

- Deterministisk TypeScript-orkestrator i `apps/worker` som kjører statusmaskinen i små batcher;
  kjørbar fra Claude Code Routines, GitHub Actions eller CLI. Inngest kan overta som hendelsesdrevet
  motor senere uten å endre stegene.
- Modell per agent er konfigurerbart (ADR 0050-adapteren tar `model`); rimeligere modeller kan
  brukes for ekstraksjon/parsing og toppmodellen for skeptiker/fagagenter. Faktisk modell spores
  alltid via `ModelRef` i provenance.

## Konsekvenser

- Domeneutvidelser (egen PR + migrasjoner): `RecipeCandidate` + status-vokabular,
  `RecipeIngredient`-felter (form/tilstand, valgfrihet, garnityr), `rejected_candidates`-arkiv,
  `MIN_ETHICS_SCORE`.
- Nye prompter: `recipe-extraction`, `recipe-dedup`, fagagent-instansene, utstyrsregler inn i
  `guided-step-generation`; stilguide-dokument for standardiseringen.
- Eksisterende agenter og gater gjenbrukes uendret der de finnes.

## Bevisst utsatt

- Pris- og tilgjengelighets-fagagenter (mangler metodikk/kilder).
- Embedding-basert dedup-søk (starter med navne-/ingrediensoverlapp).
- Inngest-kjøring og ekte crawler-implementasjon (sistnevnte aktiveres først ved vedtatt ADR 0051).
