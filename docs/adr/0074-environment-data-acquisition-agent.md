# ADR 0074: Datainnhentingsagent for miljø (Poore & Nemecek)

- Status: Akseptert
- Dato: 2026-06-14
- Relatert: ADR 0033 (miljøskår v1), ADR 0069 (delt impact-bevis i pipelinen), ADR 0073
  (ernærings-innhentingsagenten), ADR 0058 (kontrollert korpus-vekst), ADR 0068 (oppdateringsagenten)

## Kontekst

Etter ernærings-innhentingsagenten (ADR 0073) var miljødata den neste flaskehalsen: Poore & Nemecek
(2018) sine LCA-tall var håndtranskribert for bare ~4 Matvaretabellen-ingredienser i `@etisk-mat/impact`.
Resten av korpuset (løk, hvitløk, tomater, mel, melk, ost, pasta, squash …) stod uten miljødata – ikke
fordi tallene ikke finnes, men fordi de ikke var HENTET. Hele P&N-resultattabellen ligger i en binær
`.xls` i `sources/` (43 produktkategorier).

Miljø skiller seg fra ernæring: det finnes ikke et live API. «Innhenting» her er (a) å få P&N-tabellen
inn i en maskinlesbar, kildebelagt form, og (b) å mappe hver ingrediens til en P&N-produktkategori.

## Beslutning

### 1. Verifisert engangs-uttrekk → committet snapshot

`scripts/extract-poore-nemecek.py` leser den godkjente kildefilen (datasett S2, arket
«Results - Retail Weight», kolonnen «Mean») og skriver `src/fixtures/poore-nemecek-retail-weight.json`
(43 kategorier × fem per-kg-metrikker: klima, areal, forsuring, eutrofiering, knapphetsvektet vann).
Uttrekket VERIFISERES mot de håndtranskriberte fasitverdiene (de opprinnelige radene) – avbryter ved
avvik. Det committede artefaktet er JSON-en; web/worker leser aldri `.xls`-en. `xlrd` er kun et
engangs-verktøy (ingen repo-/runtime-avhengighet), på samme måte som `buildSnapshot` for Matvaretabellen.

### 2. Mappingen ER innhentingen

`buildPooreNemecekEvidence(selection)` slår opp produktkategorien i snapshotet og bygger de fem
kildebelagte per-kg-bevisene (`dimension: "environment"`, godkjent kilde `src-poore-nemecek-2018`).
Mappingen ingrediens → P&N-kategori er kvalitetsgaten: kuratert `POORE_NEMECEK_SELECTION` slås sammen
med auto-hentet `acquired-environment-selection.json`. Ingen nye tall transkriberes ved innhenting –
bare en kategori velges.

### 3. Matcher + CLI

`suggestPooreNemecekProduct(navn, kategori)` foreslår en P&N-kategori fra norske nøkkelord (med
ingredienskategori som fallback). P&N har GROVE kategorier, så forslaget er best-effort og bør
bekreftes. CLI-en:

```
pnpm --filter @etisk-mat/impact acquire-environment -- --ingredient ing-mvt-lok \
  [--product "Onions & Leeks"] [--name "Løk"] [--category grønnsak] [--label "..."] [--rationale "..."] [--dry-run]
```

validerer at kategorien finnes i snapshotet, avviser duplikat-mapping, og føyer mappingen til den
committede acquired-fixturen.

### 4. Refactor av impact (atferdsbevarende)

P&N-bevisene leses nå fra det verifiserte snapshotet via `PooreNemecekSelection` i stedet for inline
håndtranskriberte verdier. For de eksisterende ingrediensene er bevisene IDENTISKE (samme id, claim,
verdi, kilde) – verifisert av at hele testpakken (web sourced-impact, skåring, pipeline) forblir grønn.

## Konsekvenser

- Miljødekningen i Matvaretabellen-korpuset gikk fra 4 → 18 ingredienser, hentet via agenten. P&N
  dekker fem indikatorer = 60 % av miljøskårens vekt (klima 25 + areal 15 + vann 10 + eutrofi/forsuring 10),
  nok til en reell, publiserbar miljøskår for retter som bruker disse.
- Pipelinen plukker opp utvidelsen automatisk (`pipelineEnvironmentEvidenceByIngredientId`, ADR 0069).
- Ærlige hull (ingen forsvarlig P&N-kategori): salt, pepper, muskatnøtt, basilikum, smør. Disse får
  ikke miljøbevis (heller hull enn fabrikkerte tall). Proxy-valg (hvitløk→Onions & Leeks,
  pasta/mel→Wheat & Rye, soyaprodukter→Tofu, hermetisk/puré-tomat→Tomatoes) er merket i `rationale`.
- Publiserte oppskrifter re-skåres IKKE automatisk når dekningen øker (oppdateringsagenten trigger på
  formelversjon, ADR 0068). Re-vurdering ved endret dekning er naturlig neste steg.
- Avgrenset til P&N i første omgang.

## Oppfølging 2026-06-14: rundet ut miljødekningen (AGRIBALYSE + DeDuCE)

Etter P&N-innhentingen ble miljødekningen rundet ut for hele Matvaretabellen-korpuset:

- **AGRIBALYSE-økotoksisitet** (CTUe/kg, EF 3.1, src-agribalyse): de 14 nye ingrediensene mappet til
  AGRIBALYSE-produkter; verdiene verifisert mot kildefilen (`scripts/verify-agribalyse-ecotox.py`,
  20 verdier OK). Dekker pesticid-/økotoksisitets-delskåren (10 %).
- **DeDuCE-biodiversitet** (risikoflagg, src-deduce-deforestation): risikotier per vare for de samme
  ingrediensene (temperert plantedyrking → low; meieri m/ soyafôr → moderate; soya → very_high).
  Dekker biodiversitets-delskåren (20 %).
- Med P&N (60 %) + økotoksisitet (10 %) + biodiversitet (20 %) har de 18 dekkede ingrediensene nå
  inntil ~90 % miljø-indikatordekning. Gjenstår: norsk logistikk-delskår (10 %), egen
  dyrevelferds-innhenting, og re-skåring av publiserte oppskrifter ved økt dekning.
- Fortsatt KUN `environment`, kun godkjente kilder, ingen nettverk i runtime, ingen fri crawling.
