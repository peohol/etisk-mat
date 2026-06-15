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

Henter prisnivå (indeks), 12-måneders endring (prisutvikling) og forbruksvekt for matvaregruppene
(COICOP 01.1.1–01.1.9 + totaler) for siste tilgjengelige måned, og skriver et committet, hashet
snapshot.

```bash
# Forhåndsvis (ingen skriving):
pnpm --filter @etisk-mat/public-data acquire-ssb-price -- --dry-run

# Hent og skriv snapshotet:
pnpm --filter @etisk-mat/public-data acquire-ssb-price
```

- Snapshot: `packages/public-data/src/ssb/fixtures/ssb-kpi-food-snapshot.json` – **committ den**.
- Kjør på nytt for å oppdatere til en ny måned; `snapshotHash`/`retrievedAt`/`period` endres med
  dataen. En test gjenberegner hashen, så snapshotet er alltid verifisert.
- Forutsetning: `data.ssb.no` må være i kjøremiljøets egress-allowlist (allerede åpnet).
- Kilden brukes til **prisnivå/-utvikling**, ikke butikkpris per ingrediens. SSB-attribusjon kreves
  der pristall vises.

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

Beredskaps-/røyktest-skript (forklarer hva som mangler uten nøkkel, fabrikkerer aldri data):

```bash
# Uten nøkkel: skriver ut nøyaktig hva du må gjøre, henter ingenting.
pnpm --filter @etisk-mat/public-data acquire-helsedir

# Med nøkkel: ÉN røyktest-henting (skriver ut topp-nøklene i svaret).
pnpm --filter @etisk-mat/public-data acquire-helsedir -- --path "<ressurs-id eller -sti>"
```

Når nøkkelen er på plass: neste steg er å mappe «Kostråd og næringsstoffer» + «Referanseverdier for
energi og næringsstoffer» til et metodisk grunnlag for helseskåren (eget steg, ADR 0077). NLOD-krav:
oppgi Helsedirektoratet som kilde, ikke fremstå som/på vegne av dem, ikke endre det faglige innholdet.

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
  --ingredient-id ing-mvt-hvetemel --name "hvetemel" [--ean <ean>] [--density 0.55] [--gram-per-piece 60] [--dry-run]
```

Batch-runneren pinner et representativt produkt per ingrediens (`ingredientMap.ts`), slår opp via EAN
(fallback: søk + navnefilter), henter tetthet/gram-per-stykk fra Matvaretabellen-ingrediensen, og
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
