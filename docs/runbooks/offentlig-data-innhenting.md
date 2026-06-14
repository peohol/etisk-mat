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

Henting (per ingrediens; volum/stykk-varer trenger tetthet/gram-per-stykk for kr/kg):

```bash
# Uten egress/nøkkel: forklarer hva som mangler, henter ingenting.
pnpm --filter @etisk-mat/public-data acquire-kassalapp-price

# Med nøkkel: søk + velg produkt + bygg prisbevis (--dry-run for å se uten å skrive).
pnpm --filter @etisk-mat/public-data acquire-kassalapp-price -- \
  --ingredient-id ing-mvt-hvetemel --name "hvetemel" [--ean <ean>] [--density 0.55] [--gram-per-piece 60] [--dry-run]
```

Attribusjon (Kassalapp) kreves der pris vises. Produkt-feltnavn bør bekreftes ved første live henting.
