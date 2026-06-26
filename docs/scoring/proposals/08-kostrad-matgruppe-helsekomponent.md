# Forslag 08: Kostråd-drevet matgruppe-komponent i helseskåren

> **Status:** **GODKJENT av repo-eier 2026-06-26.** Vedtatt vekt: **10 %** (det reserverte D-slottet);
> matgruppe-rekkefølgen/retningene under er bekreftet. Implementeres som en NY, versjonert delkomponent
> (`health@1.3.0`) – ikke en endring av dagens terskler. Bygger på at Helsedir er godkjent kilde
> (ADR 0077, `src-helsedir-kostrad`) og at helse-kalibreringen er gjort sporbar (ADR 0109). Se ADR 0108.

## Kort sagt

Dagens helseskår (`health@1.2.1`) er **ren nutrient profiling** – den vurderer nærings­sammensetning
(fiber, protein, salt, mettet fett, sukker, energitetthet, mikronæring). Den vurderer IKKE hvilken
**matgruppe** en ingrediens tilhører. Men Helsedirektoratets kostråd er nettopp **matvarebaserte**:
«spis mer grønnsaker/frukt/bær, fullkorn, fisk, belgvekster og nøtter», «begrens rødt og bearbeidet
kjøtt, salt og sukker». To matvarer med lik næringsprofil kan stå helt ulikt i kostrådene (f.eks.
bearbeidet kjøtt vs. magert fjørfe, eller en belgvekst vs. en raffinert stivelse).

Forslaget legger til ett **matgruppe-justeringssignal** som komplementerer (ikke erstatter)
nutrient-profilen, forankret i de offisielle kostrådene. **Retningen** på hvert signal er kildebelagt
og udiskutabel (kostrådene sier eksplisitt hva som skal opp og ned). **Størrelsen** (vektene) er det
ENESTE som må kalibreres – og det skal gjøres fra kostrådenes egne kvantitative mål, ikke fabrikkeres.

## Hvorfor nå, og hvorfor dette er en gjenåpning – ikke noe nytt

Den opprinnelige `health@1.0.0` (forslag 01) HADDE en delskår «Utfallsdata for matgruppen» (vekt 20) –
det epidemiologiske/retningslinjebårne matgruppe-signalet. Den ble **tatt ut i ADR 0096** fordi det
manglet en egnet, kildebelagt datakilde – den blåste bare opp usikkerheten likt for alle. `health@1.2.x`
reserverer fortsatt 10 vektpoeng («D», ADR 0100) til «fremtidig kalibrering».

Det som manglet i 0096 – en konkret, norsk, normativ kilde for matgruppe-signalet – **er nå godkjent
og åpnet** (ADR 0077: Helsedirektoratet som kilde for `scoring_methodology`, `src-helsedir-kostrad`).
Dette forslaget fyller altså det reserverte slottet med et signal vi endelig har en godkjent kilde for.

## Kildeforankring (de kvantitative ankrene)

Fra Helsedirektoratets nasjonale kostråd (oppdatert 2024, NNR 2023). Disse er de etterprøvbare
ankrene en eventuell kalibrering skal bygge på – på samme måte som `health@1.2.1` forankret
sammensetnings­tersklene (ADR 0101):

| Matgruppe | Kostrådets mål (kvantitativt anker) | Retning |
| --- | --- | --- |
| Grønnsaker, frukt og bær | **≥ 500 g/dag** (gjerne 800 g) | ↑ oppmuntres |
| Belgvekster (bønner, linser, erter) | Mer; sentral proteinkilde i 2024-rådene | ↑ oppmuntres |
| Fullkorn | **minst 90 g fullkorn/dag** (økt fra 70–90 g i 2024-oppdateringen) | ↑ oppmuntres |
| Fisk og sjømat | **300–450 g/uke**, hvorav **≥ 200 g fet fisk** | ↑ oppmuntres |
| Nøtter og frø | Moderat, daglig; gunstig fettkvalitet | ↑ oppmuntres |
| Rødt + bearbeidet kjøtt | **inntil 350 g/uke** (rødt, tilberedt vekt; senket fra 500 g i 2024); bearbeidet så lite som mulig | ↓ begrenses |
| Tilsatt sukker / sukkerholdig drikke | **< 10 E%** (NNR); vann som drikke | ↓ begrenses |
| Salt | **≤ 5 g/dag** (allerede brukt i `health@1.2.1`) | ↓ begrenses |

**Viktig om provenans (presisering):** Disse kvantitative tallene er **eksternt sitert** fra
Helsedirektoratets kostråd-sider (lenker nederst) – de ligger **ikke** i det committede snapshotet.
Det committede snapshotet (`src-helsedir-kostrad`, ADR 0077) er en **metodikk-/provenansmanifest** på
DOKUMENTNIVÅ (id, tittel, url, status, datoer for de normative dokumentene), uttrykkelig ikke en
fullimport og ikke selve kostråd-teksten/-tallene – de eksakte sidene «Kostråd og næringsstoffer» er
ikke diskrete API-ressurser. **Før kalibrering** bør derfor steg 1 i faseplanen committe et eget,
versjonert kostråd-anker-datasett (tallene over, med kildehenvisning og `retrievedAt`) – på samme måte
som referanseverdiene allerede er transkribert i `referenceIntake.ts` (ADR 0102) – slik at ankrene har
sin egen sporbare provenans og ikke bare en ekstern lenke. Snapshotet gir den godkjente kilde-/
dokumentforankringen; anker-datasettet gir de etterprøvbare tallene.

Kilder: Helsedirektoratets kostråd-side og 2024-nyheten (lenker nederst). Salt-/sukker-retningen
håndteres allerede delvis i sammensetnings­modellen; se «Unngå dobbelttelling».

## Foreslått design

### 1. Matgruppe-klassifisering (gjenbruk + lett forfining)

Domenet har allerede `IngredientCategory` (`grønnsak`, `frukt`, `belgfrukt`, `nøtter_frø`, `korn`,
`fisk_skalldyr`, `kjøtt`, `meieri`, `egg`, `fett_olje`, …). Det dekker det meste direkte. To
forfininger kostrådene krever, men kategorien ikke fanger:

- **Fullkorn vs. raffinert korn** (kostrådet gjelder fullkorn, ikke hvitt mel/ris). Krever et
  `wholegrain`-flagg/-andel – kan utledes deterministisk fra Matvaretabellens fiber/fullkorn-data
  eller en kuratert mapping med provenans.
- **Bearbeidet vs. ubearbeidet kjøtt/fisk** (kostrådet er strengest på bearbeidet kjøtt). Krever et
  `processed`-flagg – kuratert mapping med provenans (ingen LLM-gjetting på enkelttall, prinsipp 9).

Begge mappingene er **data med kilde**, ikke skåringslogikk, og merkes `isExampleData` til de er
kvalitetssikret.

### 2. Signal per matgruppe (retning kildebelagt, størrelse kalibrert)

Hver matgruppe får et delsignal i `[0, 100]` (høyere = bedre kostråd-samsvar). **Retningen** (↑/↓)
leses direkte av kostrådene (kildebelagt). **Størrelsen** avledes fra de kvantitative ankrene over,
oversatt til måltids-/100 g-nivå (slik salt-per-porsjon i 1.2.1 ble avledet fra «≤ 5 g/dag»), og
sanity-sjekkes mot Matvaretabellen-korpuset. Ingen vekt settes «på frihånd».

### 3. Innpassing og versjonering

- Ny formelversjon **`health@1.3.0`**: legg matgruppe-komponenten i det reserverte **D-slottet**
  (10 vektpoeng i dag; kan justeres som del av godkjenningen). Aggregeres på oppskriftsnivå
  **massevektet** over ingrediensene (ikke naivt snitt – prinsipp 8), via samme renormalisering som
  resten av modellen.
- `health@1.1.0`/`1.2.1` beholdes uendret; `1.3.0` er additiv og bærer egen `confidence`/caveats.
- Kalibreringen kobles inn i kalibrerings-provenansen (ADR 0109), så også matgruppe-tersklene blir
  sporbare til `src-helsedir-kostrad`.

### 4. Confidence og forklarbarhet

Matgruppe-signalet får confidence fra klassifiserings­sikkerheten (kjent kategori + kvalitetssikret
fullkorn/bearbeidet-flagg = høy; ukjent = lav, og da trekker det ikke ned). Hver ingrediens forklares
i klartekst: «belgvekst – oppmuntret i kostrådene (+)», «bearbeidet kjøtt – begrenses (−)».

## Unngå dobbelttelling (viktig)

Sammensetnings­modellen straffer allerede salt, mettet fett, tilsatt sukker og energitetthet. For å
ikke straffe det samme to ganger:

- Matgruppe-komponenten skal være **ortogonal**: den vurderer GRUPPETILHØRIGHET (er dette en
  grønnsak/belgvekst/fullkorn/fisk vs. rødt/bearbeidet kjøtt/sukkervare), ikke nærings­tallene.
- Salt og tilsatt sukker beholdes i sammensetnings­modellen (B), IKKE i matgruppe-komponenten, for å
  unngå overlapp. Matgruppe-komponenten dekker det kostrådene sier som IKKE allerede fanges av
  næringsprofilen (selve matvarevalget).

## Risiko og begrensninger

- Fortsatt **heuristisk** nærings-/kostholdsmodell, ikke en validert medisinsk helsevurdering.
- Matgruppe-reduksjonisme: en sterkt bearbeidet plantebasert vare er ikke automatisk «sunn». Derfor
  beholdes sammensetnings­modellen som hovedmotor; matgruppe-signalet er et tillegg, ikke en overstyring.
- Daglige/ukentlige kostråds-mål vs. per-porsjon-skår: oversettelsen må gjøres forsiktig og
  dokumenteres (ikke late som en porsjon = en ukesdose).
- Krever to nye kuraterte datasett (fullkorn-, bearbeidet-flagg) med provenans før `published`.

## Foreslått faseplan

1. **Anker-datasett:** committe et eget, versjonert kostråd-anker-datasett (tallene i tabellen over)
   med kildehenvisning og `retrievedAt` – egen sporbar provenans for tallene (jf. `referenceIntake.ts`,
   ADR 0102), ikke bare en ekstern lenke.
2. **Klassifiseringsdata:** kuratert `kostrad_food_group`-mapping (gjenbruk `IngredientCategory` +
   fullkorn/bearbeidet-flagg) med kilde, `isExampleData` til kvalitetssikret.
3. **Rene avbildninger:** `mapFoodGroupAlignment(...)` i `@etisk-mat/scoring` (ren funksjon, ingen
   skår-publisering), med tester – speiler hvordan 1.2.x-avbildningene er bygd.
4. **Kalibrering:** avled størrelsene fra anker-datasettet; sanity-sjekk mot korpuset; før tallene
   inn i kalibrerings-provenansen (ADR 0109).
5. **Versjon:** `health@1.3.0` + `health-recipe@1.3.0`, doc i `docs/scoring/`, ADR.
6. **Visning:** matgruppe-bidraget forklart per ingrediens/oppskrift; kostråd-kilden kreditert på
   `/kilder` (allerede gruppert under «Faglig grunnlag for helsevurderingen»).

## Repo-eiers beslutning (2026-06-26)

> **Vedtatt:** Ja til komponenten. **Vekt = 10 %** (det reserverte D-slottet). Matgruppe-rekkefølgen
> og retningene i tabellen over er bekreftet, inkludert at **bearbeidet kjøtt** trekker sterkest ned
> («spis minst mulig», WHO/IARC gruppe 1) og at **belgvekster** løftes sterkest opp. Magert hvitt
> kjøtt/egg/magert meieri er **nøytrale** i v1. Salt/sukker holdes i sammensetnings­modellen (ingen
> dobbelttelling). Eksakte tall innenfor hvert bånd avledes/kalibreres og sanity-sjekkes mot korpuset
> før publisering; ingen vekt fabrikkeres.

## Opprinnelige åpne spørsmål (nå besvart, beholdt som historikk)

1. **Vil du ha en matgruppe-komponent i det hele tatt**, eller skal helse forbli ren nutrient
   profiling? → **Ja.**
2. **Vekt:** D-slottet (10 av 90→100) eller annet nivå? → **10 % (D-slottet).**
3. **Hvilke matgrupper / retning** i v1? → **Tabellen over, bekreftet.**
4. **Bearbeidet kjøtt:** hardt nedtrekk (WHO/IARC gruppe 1) eller mildere? → **Hardest ned.**
5. **Fullkorn-/bearbeidet-flagg:** deterministisk eller kuratert? → **Deterministisk der data finnes,
   ellers kuratert (med provenans, `isExampleData` til kvalitetssikret).**
6. **Magrere meieri / hvitt kjøtt / egg:** nøytrale eller egne signaler? → **Nøytrale i v1.**

---

Kilder (kostråds-tall): [Kostrådene – Helsedirektoratet](https://www.helsedirektoratet.no/faglige-rad/kostradene-og-naeringsstoffer/kostrad-for-befolkningen),
[Dette bør du spise – nye nasjonale kostråd 2024](https://www.helsedirektoratet.no/nyheter/dette-bor-du-spise--nye-nasjonale-kostrad-fra-helsedirektoratet).
Godkjent kilde-/dokumentforankring (på dokumentnivå): `@etisk-mat/public-data` Helsedir-metodikk-
snapshot (`src-helsedir-kostrad`, ADR 0077). De kvantitative ankrene over er eksternt sitert herfra og
bør committes som eget anker-datasett før kalibrering (faseplan steg 1).
