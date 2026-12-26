# Runbook: Kildedyr-klassifisering via fil-håndtrykk (ADR 0138/0140)

Slik klassifiseres hvilket dyr en ingrediens stammer fra (`suggestWelfareSource`), så dyrevelferd kan
auto-innhentes fra riktig rubrikk, **uten API-nøkkel** (samme fil-håndtrykk som import-pipelinen, ADR
0053). Modellen tolker KUN tekst; velferdstallene er deterministiske (prinsipp 9). Et entydig kildedyr
persisteres deterministisk; et «usikker»-svar auto-innhentes ALDRI (ADR 0135).

Ordinære hull (klima, dyrevelferd, næring, pris) fylles av agentkøen ([`agent-api.md`](agent-api.md)).
De tidligere håndtrykkene for «fyll hull» og byttealternativer er fjernet (ADR 0147 og 0124 er historikk).
Byttealternativer legges inn på oppskriftssiden.

## Kildedyr-klassifisering – steg for steg

0. **Finn hvilke ingredienser som mangler kildedyr** (animalske varer uten velferds-mapping):

   ```bash
   pnpm --filter @etisk-mat/worker agent welfare-source list
   ```

   Skanner korpuset (Matvaretabellen + pipeline-utkast), ekskluderer allerede mappede og bevisst
   utelatte (ikke-norsk meieri), og skriver en ferdig `start`-kommando per ingrediens som gjenstår.

1. **Klargjør** klassifiseringen for én ingrediens (skriver prompt-fila):

   ```bash
   pnpm --filter @etisk-mat/worker agent welfare-source start --ingredient ing-mvt-matflote
   ```

   Navn/kategori slås opp automatisk fra korpuset. Mangler ingrediensen, oppgi den:
   `--name «matfløte» --category meieri`.

2. **Svar** (utføreren): les `data/pipeline/agent/welfare-source/<id>/classify.prompt.md` og skriv KUN
   JSON til `data/pipeline/agent/welfare-source/<id>/classify.response.json`, f.eks.:

   ```json
   {
     "suggestion": {
       "ingredientId": "ing-mvt-matflote",
       "sourceAnimal": "melkeku",
       "rationale": "matfløte er et kumelkprodukt",
       "confidence": 0.95
     },
     "status": "needs_review"
   }
   ```

   Er du i tvil om dyret: sett `"sourceAnimal": null` («usikker»). Bedre enn å gjette feil.

3. **Send inn** svaret (validerer + persisterer trygt):

   ```bash
   pnpm --filter @etisk-mat/worker agent welfare-source submit --ingredient ing-mvt-matflote
   ```

   - **Entydig dyr** → klassifiseringen skrives til `acquired-welfare-sources.json` (commit den!).
     Web skårer oppskrifter live (ADR 0141–0143), så effekten slår inn ved neste visning – intet bundle-steg.
   - **«Usikker» (null)** → ingenting persistert; hullet blir stående for agentkøen (`missing_welfare`).
   - **Ugyldig svar** → kjøringen stopper med valideringsfeil i klartekst. Rett svar-fila og send inn på nytt.

   Legg til `--dry-run` for å se hva som ville skjedd uten å skrive noe.

## Hvorfor håndtrykk og ikke direkte API?

Repo-eier valgte spor A (ADR 0140): ingen API-nøkkel, ingen kostnad, konsistent med import-pipelinen.
Den direkte Anthropic-adapteren (ADR 0050) ligger sovende til Console ev. tas i bruk – da byttes
ekko-klienten ut uten endring i validering/provenance.
