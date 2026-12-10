# Runbook: Frakoblede forslags-workflows via Routine-håndtrykk (ADR 0140)

Slik kjøres de FRAKOBLEDE forslags-workflowene mot en modell – **uten API-nøkkel**, via en Claude
Code-Routine på abonnementet (samme fil-håndtrykk som import-pipelinen, ADR 0053):

- **Kildedyr-klassifisering** (`suggestWelfareSource`, ADR 0138): hvilket dyr en ingrediens stammer fra,
  så dyrevelferd kan auto-innhentes fra riktig rubrikk.
- **Substitusjons-forslag** (`suggestSubstitutions`, ADR 0124): hvilke ingredienslinjer som kan byttes ut.
- **Fyll hull** (`suggestGapFill`, ADR 0147): manglende ingrediens-data (pris/klima/næring/dyrevelferd)
  admin har sendt til agentene fra en ingrediensside – tolker hintet til en oppslagsnøkkel, henter så
  tallet deterministisk fra en godkjent kilde.

Modellen tolker KUN tekst. Velferds-/faktatall er deterministiske (prinsipp 9). Et entydig kildedyr
persisteres deterministisk; et «usikker»-svar auto-innhentes ALDRI – det går til admin (ADR 0135).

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

2. **Svar** (Routinen): les `data/pipeline/agent/welfare-source/<id>/classify.prompt.md` og skriv KUN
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
   - **«Usikker» (null)** → ingenting persistert; ingrediensen går til admin-review (`missing_welfare`).
   - **Ugyldig svar** → kjøringen stopper med valideringsfeil i klartekst. Rett svar-fila og send inn på nytt.

   Legg til `--dry-run` for å se hva som ville skjedd uten å skrive noe.

## Substitusjons-forslag – steg for steg

1. **Klargjør** – enten direkte fra en pipeline-oppskrift (anbefalt: konteksten bygges automatisk fra
   oppskriftens linjer + ingredienskorpuset), eller fra en håndskrevet kontekst-fil:

   ```bash
   # Fra en importert oppskrift (data/pipeline/recipes/<id>.json):
   pnpm --filter @etisk-mat/worker agent substitutions start --recipe <oppskrift-id>

   # Eller med en håndskrevet kontekst (oppskrifter utenfor fil-pipelinen):
   pnpm --filter @etisk-mat/worker agent substitutions start --input ctx.json --key eggerore
   ```

   `--recipe` slår opp ingrediensnavn/-kategori mot korpuset og tilbyr hele korpuset som lovlige
   erstatninger. `ctx.json`-form (kun for `--input`): `{ "recipeTitle": "...", "ingredients":
   [{ "position": 0, "ingredientId": "...", "name": "...", "category": "..." }], "availableIngredients":
   [{ "id": "...", "name": "..." }] }`.

2. **Svar** (Routinen): les `…/suggest.prompt.md`, skriv KUN JSON til `…/suggest.response.json`.

3. **Send inn**:

   ```bash
   pnpm --filter @etisk-mat/worker agent substitutions submit --key eggerore
   ```

   Det validerte forslaget lagres som artefakt (`…/suggestions.json` + `run.json` + `meta.json`). Det
   persisteres IKKE til databasen automatisk – det går gjennom admin-review.

4. **Bak inn forslagene** så admin-flaten kan vise dem (committ den genererte fila etterpå):

   ```bash
   pnpm sync:substitution-suggestions
   ```

5. **Godkjenn i admin** på `/admin/substitutions` under «KI-forslag til vurdering»: hvert forslag vises
   med oppskrift/linje + alternativer. «Godkjenn» fester en kilde (manual_entry) og lagrer det som en
   vanlig `IngredientSubstitution` (sporbar til agent-kjøringen via `provenanceRunId`); det vises da på
   oppskriftssiden og i matlagingsmodus. Posisjon valideres mot den VISTE oppskriften – et forslag kan
   aldri lande på feil linje.

## Fyll hull (pris/klima/næring/dyrevelferd) – steg for steg

> Avviklet (ADR 0190): knappen «Send til agentene» finnes ikke lenger. Datahull fylles av agentkøen (ADR 0177).

Køen fylles fra admin-flaten: på en ingrediensside trykker admin «Send til agentene» på et manglende
dimensjons-kort, som lagrer et hint i `ingredient_gap_hints` (Supabase). Routinen tømmer køen slik:

0. **Se køen** (alle innsendte hint + en ferdig `start`-kommando per hull):

   ```bash
   pnpm agent gap-fill list
   ```

   Krever `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` (leser hint-køen).

1. **Klargjør** kilde-oppslaget for ett hull (skriver prompt-fila):

   ```bash
   pnpm agent gap-fill start --ingredient <id> --dimension <price|environment|nutrition|welfare>
   ```

   Ingrediensnavn/-kategori slås opp fra korpuset; admins kommentar/kilde-lenke legges ved (lenken
   crawles ALDRI, ADR 0051 – den er kun en pekepinn, og merkes som kilde-KANDIDAT om den er på et
   godkjent domene).

2. **Svar** (Routinen): les `data/pipeline/agent/gap-fill/<id>__<dim>/select.prompt.md` og skriv KUN
   JSON til `…/select.response.json`. Oppgaven er å velge en presis oppslagsnøkkel (`lookupKey`) – ren
   tekst-tolkning, aldri et faktatall. Er du i tvil, sett `"lookupKey": null` («usikker») – da innhentes
   ingenting og hullet forblir hos admin (bedre enn å gjette feil vare).

3. **Send inn** – KODEN henter kandidaten deterministisk (prinsipp 9: tallet kommer aldri fra modellen):

   ```bash
   pnpm agent gap-fill submit --ingredient <id> --dimension <dim>
   ```

   - **pris** → Kassalapp (`kr/kg`, krever `KASSALAPP_API_TOKEN` + `kassal.app` i allowlisten; uten token
     degraderer det til best-effort uten kandidat).
   - **miljø** → Poore-Nemecek-produktmapping. **næring** → Matvaretabellen-treff. **velferd** → ingen
     egen innhenting; peker til kildedyr-sporet over (`agent welfare-source`).
   - Forslaget lagres som artefakt (`…/suggestion.json` + `run.json` + `context.json`); INGENTING
     publiseres – det går gjennom admin-review.

4. **Bak inn forslagene** (committ den genererte fila etterpå):

   ```bash
   pnpm sync:gap-fill-suggestions
   ```

5. **Godkjenn i admin** på `/admin/gap-fill` («Forslag»): hvert forslag vises i klartekst med foreslått
   verdi og «Godkjenn og legg inn» / «Ikke nå». Godkjenning bygger de kildebelagte bevisene deterministisk
   og lagrer dem live, så verdien vises på ingredienssiden uten deploy (ADR 0149/0150). Da lukkes hintet i
   køen, og «Sendt til agentene»-markøren forsvinner.

## Hvorfor håndtrykk og ikke direkte API?

Repo-eier valgte spor A (ADR 0140): ingen API-nøkkel, ingen kostnad, konsistent med import-pipelinen.
Den direkte Anthropic-adapteren (ADR 0050) ligger sovende til Console ev. tas i bruk – da byttes
ekko-klienten ut uten endring i validering/provenance.
