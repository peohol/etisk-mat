# Runbook: Innhenting fra offentlige data – SSB (pris) og Helsedirektoratet (metodikk) (ADR 0077)

To godkjente, norske offentlige kilder (kilderegisteret, ADR 0051/0055):

| Kilde | Dimensjon | API | Status |
| --- | --- | --- | --- |
| SSB (`src-ssb`) | `price` (prisutvikling) | PxWebApi, `data.ssb.no` | **Åpen** – hentes uten nøkkel |
| Helsedirektoratet (`src-helsedir-kostrad`) | `scoring_methodology` | Innholdstjenesten, `api.helsedirektoratet.no` | Krever **abonnementsnøkkel** |
| Kassalapp (`src-kassalapp`) | `price` (kr/porsjon) | `kassal.app/api/v1` | Krever **egress + API-nøkkel** |

Begge bor i pakka `@etisk-mat/public-data`. Kjernefunksjonene gjør ingen nettverkskall; API-ene
treffes KUN av innhentingsskriptene under. Alle tall gjengis uendret med kildeangivelse (NLOD/CC BY).

## SSB – konsumprisindeks per matvaregruppe (åpen)

Henter konsumprisindeksen per måned (de siste 40 månedene) for varegruppene ingrediensene er koblet til, og
gruppene over dem, og skriver et committet, hashet snapshot. Gamle butikkpriser justeres med indeksen
([recipe-price@1.2.0](../scoring/recipe-price-1.2.0.md)). SSB publiserer en ny måned rundt den 10.

```bash
# Forhåndsvis (ingen skriving):
pnpm --filter @etisk-mat/public-data acquire-ssb-price -- --dry-run

# Hent og skriv snapshotet:
pnpm --filter @etisk-mat/public-data acquire-ssb-price
```

- Snapshot: `packages/public-data/src/ssb/fixtures/ssb-price-index-snapshot.json` – **committ den**.
- Kjør på nytt hver måned. Skriptet svarer `UENDRET` (ingenting skrives) eller `NYE TALL`. En test
  gjenberegner hashen, så snapshotet er alltid verifisert.
- Får en ingrediens en ny gruppe, endres `ingredientGroups.ts`. Øk versjonen, før endringen i
  [recipe-price-1.2.0.md](../scoring/recipe-price-1.2.0.md), og hent på nytt, så den nye gruppen er med.
- Forutsetning: `data.ssb.no` må være i kjøremiljøets egress-allowlist (allerede åpnet).
- Kilden brukes til **prisutvikling**, ikke butikkpris per ingrediens. SSB-attribusjon kreves der en
  justert pris vises.

## Helsedirektoratet – kostråd/referanseverdier (krever nøkkel)

Innholdstjeneste-API-et er bak Azure API Management og krever en abonnementsnøkkel. **Engangsoppsett
(repo-eier):**

1. Gå til <https://utvikler.helsedirektoratet.no> og registrer en bruker.
2. Abonner på «Innholdstjenesten» og kopier abonnementsnøkkelen (subscription key).
3. Legg nøkkelen i `.env` lokalt (gitignored) og som GitHub-secret i miljøet:

   ```bash
   HELSEDIR_SUBSCRIPTION_KEY=<din-nøkkel>
   ```

   Nøkkelen er en hemmelighet og skal **ALDRI** committes.

Innhentingsskript (forklarer hva som mangler uten nøkkel, fabrikkerer aldri data):

```bash
# Uten nøkkel: skriver ut nøyaktig hva du må gjøre, henter ingenting.
pnpm --filter @etisk-mat/public-data acquire-helsedir

# Med nøkkel, DEFAULT: henter det kuraterte utvalget normative dokumenter og skriver
# metodikk-snapshotet (forhåndsvis med --dry-run).
pnpm --filter @etisk-mat/public-data acquire-helsedir -- --dry-run
pnpm --filter @etisk-mat/public-data acquire-helsedir

# Med nøkkel, ad-hoc røyktest: ÉN henting av en vilkårlig ressurs (skriver ut topp-nøklene).
pnpm --filter @etisk-mat/public-data acquire-helsedir -- --path "retningslinjer"
```

- Snapshot: `packages/public-data/src/helsedir/fixtures/helsedir-methodology-snapshot.json` –
  **committ den**. Utvalget av dokumenter er kuratert i `src/helsedir/curated.ts` (utvid ved å føye
  til en linje). En test gjenberegner `snapshotHash`, så snapshotet er alltid verifisert.
- Kjør på nytt for å oppdatere (kildens `sistOppdatert` o.l. og dermed hashen endres); `retrievedAt`
  oppdateres. Mangler en kuratert id i API-et, feiler skriptet høylytt i stedet for å droppe den.
- **Hva snapshotet er / ikke er:** En sporbar **manifest** av de normative kostråd-/ernærings­-
  dokumentene (id, tittel, url, status, datoer, tema) som utgjør det metodiske grunnlaget for
  helseskåren – metadata gjengitt uendret (NLOD). Det er IKKE per-ingrediens-tall (Matvaretabellens
  rolle) og IKKE en ferdig skåringsformel. De eksakte nettsidene «Kostråd og næringsstoffer» (faglige
  råd) og «Referanseverdier for energi og næringsstoffer» finnes ikke som diskrete API-ressurser;
  referanseverdiene (NNR 2023) ligger transkribert i `packages/scoring/src/referenceIntake.ts`
  (ADR 0102).
- **Neste steg:** mappe dette normative grunnlaget til vekting i en versjonert helse-skåringsformel –
  en egen modellbeslutning (ADR 0077), bevisst ikke gjort i innhentingen. NLOD-krav: oppgi
  Helsedirektoratet som kilde, ikke fremstå som/på vegne av dem, ikke endre det faglige innholdet.

## Kassalapp – kr per porsjon (krever egress + nøkkel)

Faktiske norske butikkpriser per produkt → regnes om til NOK/kg → mates inn i prisformelen
(`estimateRecipePricePerServing`), som gir et nøytralt **kr/porsjon-ESTIMAT** (ikke en pris-skår,
ADR 0078). **To engangs-forutsetninger (repo-eier):**

1. Legg `kassal.app` i kjøremiljøets **egress-allowlist** (Claude Code på web – miljøoppsett).
2. Sett API-nøkkelen (Bearer-token fra <https://kassal.app>, gratis-tilgang = hobbybruk):

   ```bash
   KASSALAPP_API_TOKEN=<din-token>
   ```

   Hemmelighet – committes ALDRI. Kommersiell bruk krever betalt Kassalapp-tilgang (revurder da `allowedUse`).

Henting – to skript (begge gjør INGEN kall uten egress + nøkkel):

```bash
# 1) BATCH (anbefalt): hele den kuraterte mappingen (ingredientMap.ts) for de publiserte
#    oppskriftene → committer fixtures/kassalapp-price-selection.json. Rate-limit-vennlig.
pnpm --filter @etisk-mat/public-data acquire-kassalapp-pricelist [--dry-run]

# 2) ENKELT (beredskap, per ingrediens; volum/stykk-varer trenger tetthet/gram-per-stykk):
pnpm --filter @etisk-mat/public-data acquire-kassalapp-price -- \
  --ingredient-id ing-mvt-hvetemel --ean <strekkode> [--density 0.55] [--gram-per-piece 60] [--dry-run]
#    Ukjent strekkode? `--name "hvetemel"` i stedet for `--ean` lister treffene uten å lagre noe.
```

En pris lagres bare for en vare noen har valgt (ADR 20261226-sdbw): navnesøk gir aldri en lagret pris.

Batch-runneren pinner et representativt produkt per ingrediens (`ingredientMap.ts`), slår opp via EAN
(finnes ikke varen lenger, utelates ingrediensen), henter tetthet/gram-per-stykk fra Matvaretabellen-ingrediensen, og
velger deterministisk laveste gyldige NOK/kg som **hovedtall**. I tillegg beregnes et **«typisk
spenn»** (`computePriceBand`, ADR 0080) fra sammenlignbare hverdagsvarer i samme søk – økologisk/
premium/barnemat filtreres bort, og spennet trimmes rundt hovedtallet. Snapshotet bygges om til
`price`-`EvidenceItem`-er av `priceList.ts`; oppskriftssidene viser «≈ X kr per porsjon» og ingrediens­-
sidene viser kr/kg + «typisk X–Y kr/kg» + «Sist sjekket dd.mm.åååå».

**Cadence:** råvarepris beveger seg sakte – kjør batch-runneren med jevne mellomrom (kvartalsvis er
nok) og commit det nye snapshotet. Hentingen skalerer med antall DISTINKTE ingredienser, ikke
oppskrifter. Selve planleggingen (Routine/cron, ADR 0053) er en repo-eier-/miljøhandling.

**Bekreftet ved første live henting (2026-06-14):** feltnavnene stemmer med det tolerante skjemaet
(`current_price` som tall i søk og `{ price }` ved EAN-oppslag; `weight`/`weight_unit`; `store.name`;
`products`-wrapper). Ett reelt avvik: `weight`/`weight_unit` er ofte `null` og pakkestørrelsen står i
NAVNET (f.eks. «Hvetemel 1kg») – håndteres av `parseWeightFromName`/`resolveProductWeight` (konservativ,
gjetter ikke). `ing-mvt-miso` finnes som paste i katalogen, men uten prisdata → utelatt (ingen pris
fabrikkeres). Attribusjon (Kassalapp) kreves der pris vises.
