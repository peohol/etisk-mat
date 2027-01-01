# Kildegodkjenning – praktisk vurderingsflyt

Denne policyen beskriver **hvordan** en kilde vurderes og besluttes brukt, og utfyller
`initial-source-policy.md` (grunnreglene) og ADR 0008 (kilderegister). Den er praktisk: målet er at
et menneske trygt kan avgjøre om en kilde kan brukes, og at status er synlig.

> **Status i dette repoet:** Flyten finnes foreløpig som **fixture/admin-dev-visning**
> (`/admin/sources`, data i pakken `@etisk-mat/sources`). Flere reelle kilder er menneskelig
> godkjent (`approved + full`), dimensjons-avgrenset: **Matvaretabellen**, **Fineli**
> og **USDA FoodData Central** (`nutrition`, USDA bare når Matvaretabellen mangler varen, og da også for vekt (`density`)); **Poore & Nemecek 2018**, **AGRIBALYSE**, **DeDuCE** og
> **Helsedirektoratet/Miljødirektoratet** (klima/miljø-kostråd) (`environment`);
> **Veterinærinstituttets Fiskehelserapport**, **Animalia (Kjøttets tilstand)** og **Mattilsynet**
> (åpne data/dyrevelferd) (`animal_welfare`); **NNR 2023-bakgrunnsartikler**, **Helsedirektoratet**
> (kostråd/referanseverdier) og **GBD/IHME** (`scoring_methodology`); **SSB** og **Kassalapp**
> (`price`); **Matvaretabellen** og **FAO/INFOODS Density Database** (`density`). De fleste er
> åpne/NLOD/CC og kommersielt trygge. **Kassalapp** og **GBD/IHME** har derimot **ikke-kommersielle**
> lisenser og er bare satt til `full` fordi repo-eier behandler prosjektet som ikke-kommersielt
> (beslutning 2026-06-15) – begge **må revurderes** (betalt/oppgradert tilgang + ny lisensvurdering)
> før en eventuell kommersialisering. **PhyFoodComp** (CC BY-NC-SA) er fortsatt `restricted` – kun
> metode-/valideringsreferanse, aldri innebygd data. Øvrige reelle kilder (BarentsWatch, Open Food
> Facts, Mattilsynet-pesticid m.fl.) er `candidate` til lisens/endepunkt er bekreftet. Ingen live
> import eller crawling skjer ennå; henting fra de godkjente API-ene (Helsedirektoratet/SSB/Kassalapp/
> Mattilsynet) forutsetter dessuten at vertene legges i miljøets egress-allowlist. **Mattilsynet** er
> også godkjent for holdbarhet, og **EFSA** bare for mat etter åpning (2026-12-27). Matvett og tre amerikanske universitetsveiledere er
> godkjent for dager etter åpning (2027-01-01, [#1068](https://github.com/peohol/etisk-mat/issues/1068)). Alle har bare dimensjonen `shelf_life`, se
> [Mattilsynet og EFSA](reviews/holdbarhet-mattilsynet-efsa.md) og [de andre](reviews/holdbarhet-etter-apning.md).

## Formål

Kildegodkjenning skiller det vi *kan* vise som **reelle** fakta/skårer fra det som bare er
identifisert eller eksempeldata. Provenance-/publiserbarhetsgaten (`assessEvidenceSourceApproval` /
`assessRecipePublishability`) håndhever dette teknisk; denne policyen er den **menneskelige**
beslutningsprosessen bak den.

## Vurderingsstatus (`SourceRecord.approvalStatus`)

- **`candidate`** – identifisert, men lisens/bruksrett er **ikke** vurdert. Skal ikke brukes til
  reelle data. (Standard for alt nytt.)
- **`approved`** – lisens og tillatt bruk er vurdert og godkjent. Kun disse kan brukes til reelle
  data. Domeneskjemaet krever lisens, konkret `allowedUse` (ikke `unknown`) og minst én tillatt
  dimensjon for at en kilde kan settes `approved`.
- **`restricted`** – kan brukes, men med begrensninger (f.eks. bare metadata, eller bare etter
  avtale). Begrunnelse i `notes`/vurderingen.
- **`rejected`** – vurdert og forkastet (opphavsrett, kvalitet, manglende relevans e.l.).

## Tillatt bruk (`SourceRecord.allowedUse`)

Domenevokabular (bruk disse navnene; merk at de avviker fra enkelte uformelle begreper):

- **`full`** – verdier kan reproduseres i publisert output (skår/faktapanel). *(Tilsvarer uformelt
  «full».)*
- **`reference_only`** – kan refereres/utledes, men ikke reproduseres direkte. *(Nærmest uformelt
  «derived_only».)*
- **`metadata_only`** – bare metadata (navn, eksistens), ikke verdier.
- **`restricted`** – sterkt begrenset bruk; krever særskilt vurdering. *(Nærmest uformelt «none».)*
- **`unknown`** – rettigheter ikke vurdert ennå.

**`approved` + `full` kreves for vanlig publiserbar bruk** i scoring og faktapanel. Alt annet
blokkeres av publiserbarhetsgaten (en `approved`-kilde med `reference_only` slipper f.eks. ikke
gjennom for å reprodusere en verdi).

## Lisens/bruksrett vurderes separat fra faglig kvalitet

To uavhengige akser:

- **Rettigheter** (lisens, opphavsrett, bruksvilkår) → styrer `allowedUse` og om noe kan bli
  `approved`.
- **Faglig kvalitet/pålitelighet** → `reliabilityTier` (high/medium/low/unknown), og inngår i
  confidence.

En kilde kan være faglig utmerket, men rettighetsmessig utilgjengelig (→ ikke `approved`), eller
fritt lisensiert men faglig svak. **Begge** må vurderes.

## Geografisk relevans

Vurder eksplisitt hvor kilden er representativ: **Norge / Norden / EU / globalt**. Utenlandske
kilder (f.eks. fransk LCA-database) kan brukes som proxy, men norske produksjons-, transport- og
importforhold må vurderes separat og fanges i caveats.

## Egnethet per dimensjon

Egnethet vurderes **per dimensjon** – en kilde kan være god for én og uegnet for en annen
(f.eks. en kostrådskilde er god som *metodikk* for helse, men er ikke rå ingrediens-næringsdata).

Domenets `SourceRecord.allowedForDimensions` bruker `SourceDimension`:
`recipe`, `nutrition`, `price`, `environment`, `animal_welfare`, `shelf_life`, `scoring_methodology`.

Noen konseptuelle skiller finnes ikke som egne domeneverdier ennå, og fanges i vurderingens
`relevantDimensions`/`qualityNotes` i stedet for å utvide domenet:

- **density/conversion** (tetthet, gram-per-stk) – egnethet noteres i vurderingen; teknisk knyttes
  faktatallet via `AttributeProvenance`.
- **health_guidance / environment_guidance** – normativ/metodisk veiledning; mappes til
  `scoring_methodology` (+ `environment` der relevant), ikke til rå `nutrition`/`environment`-data.

## Beslutningen er menneskelig

Agenter/automatikk kan **foreslå** kandidater og utkast til vurdering, men selve godkjenningen er en
**menneskelig beslutning** med navngitt reviewer. Ingen agent setter en kilde til `approved`.

## Minimumskrav: `candidate` → `approved`

Alle må være oppfylt:

1. Lisens/bruksvilkår er funnet og dokumentert (`licenseNotes`), og tillater den planlagte bruken.
2. `allowedUse` er satt konkret (ikke `unknown`); `full` kun der rettighetene faktisk tillater
   reproduksjon av verdier.
3. Minst én `allowedForDimensions` er satt, og egnethet per dimensjon er vurdert.
4. Geografisk relevans er vurdert og caveats er notert.
5. Faglig kvalitet (`reliabilityTier`) og en confidence er satt.
6. Navngitt reviewer og review-dato er registrert, med en dato for neste revurdering.

## Grunner til `restricted` og `rejected`

- **`restricted`:** bruk tillatt bare delvis (f.eks. kun metadata, kun etter avtale, kun
  ikke-kommersielt), eller kvalitet/relevans god nok bare for avgrensede formål.
- **`rejected`:** opphavsrett tillater ikke bruk, kilden er upålitelig/uegnet, eller den er
  irrelevant for våre dimensjoner.

## Krav til vurderingsmetadata

Hver vurdering skal bære: **reviewer**, **review-dato** (`lastReviewedAt`), **neste revurdering**
(`nextReviewDueAt`), **caveats**, **confidence**, samt lisens-/kvalitetsnotater. I v1 ligger disse
review-feltene i admin-laget (`SourceAssessment` i `apps/web/src/data/sources.ts`), mens
`SourceRecord` (domenet) bærer de gate-relevante feltene (`approvalStatus`, `allowedUse`,
`allowedForDimensions`, `license`, `reliabilityTier`). Å løfte review-metadata inn i domenet er en
senere, egen vurdering (krever ADR + ev. migrasjon).

## Neste steg

Konkrete kandidatkilder er listet for **menneskelig vurdering** (se `/admin/sources` og
`initial-source-policy.md`). Ingen er godkjent. Neste steg er at et menneske vurderer lisens/bruksrett
og egnethet per dimensjon, og eventuelt setter enkeltkilder til `approved` (utenfor denne PR-en).
