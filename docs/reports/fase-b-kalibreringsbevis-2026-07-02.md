# Fase B – kalibreringsbevis etter matcher-/utstyrslaget (produksjonsklargjøring Fase 3/5)

> Dato: 2026-07-02. Kjørt av KI-agenten via fil-håndtrykket (ADR 0053), rett etter at
> ingrediens-matcheren (ADR 0153) og utstyrslaget (ADR 0154) ble merget, og rett etter
> Fase 2-nullstillingen av oppskrifts-katalogen. Formål: måle om kalibreringen faktisk hjalp,
> med Fase A (`fase-a-oppskrifts-pipeline-2026-07-01.md`) som sammenligningsgrunnlag.

## Hva ble kjørt

Tre NYE oppskrifter fra Wikibooks Cookbook (batch 3 i frølisten, alle verifisert som ekte
oppskriftssider mot API-et), valgt for å treffe de kalibrerte lagene: meieri/velferd (Tzatziki),
kokt rett med kokekar (Grønnsaksuppe), og rå flertrinnsrett med blender + mange grønnsaker
(Gazpacho). Crawlet med `pnpm pipeline crawl` (robots/rate limit håndhevet), deretter hele løypa
ekstraksjon → standardisering → dedup → acquire-gaps → kanonisering → bevis → skåring → forklaring
→ veiledede steg → skeptiker → publiseringsgate.

| Oppskrift | Sluttstatus | Blokkere (alle formbaserte) | Skårer (helse/miljø/etikk) |
|-----------|-------------|------------------------------|----------------------------|
| **Tzatziki** | needs_review | valgfrie linjer (sitronsaft, hvit pepper), mengde-i-notat (dill), uspesifisert salt/pepper | 67 / 76 / 71 |
| **Grønnsaksuppe** | needs_review | ÉN: uspesifisert smør | 78 / 83 / 80 |
| **Gazpacho** | needs_review | valgfrie/uspesifiserte linjer (chili, koriander, salt, pepper, garnityr-brød) | 78 / 74 / 76 |

Alle tre er gyldige terminaltilstander: blokkerne reflekterer KILDENS natur («to taste»,
valgfrie linjer), ikke pipeline-svikt, og publiseringsgaten holder linja (ingen publisert
oppskrift med udefinert mengde). Kandidatene ligger klare i admin-køen (`/admin/pipeline`) med
ett-klikks-løsninger (sett mengde / fjern linje / avvis).

## Måling mot Fase A (kalibreringseffekten)

### Ingrediens-matcheren (ADR 0153) – funn #2/#5 LUKKET

- **Auto-hentet uten inngrep:** agurk, dill, nepe, **grønn paprika → `ing-mvt-paprika-gronn`** –
  det siste er slug-disambigueringen (funn #5) i live drift: «Paprika, grønn, rå» kolliderte med
  eksisterende `ing-mvt-paprika` på basisnavn og ble automatisk disambiguert til egen variant i
  stedet for å avvises.
- **Ambiguitet håndteres ærlig:** yoghurt (mange varianter), stangselleri (norsk/importert/uspesifisert
  med margin < 15) og salt/pepper gikk til review i stedet for gjetting – korrekt oppførsel.
  To målrettede `acquire --food-id` (yoghurt 01.011, stangselleri 06.068) løste dem; i Fase A
  krevdes samme inngrep for varer matcheren BOMMET på – nå kreves det kun for genuint tvetydige.
- **Ingen bom av Fase A-typen:** ingen ingrediens som finnes entydig i Matvaretabellen ble opprettet
  som tomt utkast.
- **Datalån-mønsteret** (ADR 0130) brukt deklarativt for yoghurt-utkastet (→ `ing-mvt-yoghurt`,
  samme vare) og vineddik (→ eplecidereddik, nær identisk eddik) – sporbart, aldri oppdiktet.

### Utstyrslaget (ADR 0154) – falske positive i praksis borte

Fase A-kjøringene ga 5–14 `unused_equipment`-advarsler PER oppskrift (kniv, skjærefjøl,
kjøkkenvekt, måleskjeer, stekespade, «bolle til gulrøtter» …). Denne kjøringen, med R13-styrte
steg og den toveise detektoren:

- **Gazpacho:** 0 utstyrs-issues (11 utstyrsenheter, 5 beholdere med maskinlesbar kobling).
- **Grønnsaksuppe:** 1 advarsel («suppeboller» – entall/flertall-gap i reservestien for ord utenfor
  vokabularet).
- **Tzatziki:** 1 advarsel («måleskjeer» – trinnteksten sier «mål opp dillen» uten ss-tall i selve
  teksten, så handlingsimplikasjonen slo ikke inn).
- **Ingen falske `missing_equipment`** (og ingen ekte – utstyrslistene var komplette, R8/R13).

Fra ~10 falske per oppskrift til ≤1 grensesak per oppskrift. De to grensesakene er loggført som
kalibreringsjusteringer (se «Gjenstående funn»).

### Prosess-funn

- **Fase A-funn #4 bekreftet** (stale kanoniserings-prompt): hver kandidat kostet én ekstra
  submit-runde fordi kanoniserings-prompten skrives før acquire-gaps utvider korpuset.
  Ferskhetssjekken fanget det hver gang (trygt), men det er fortsatt et effektivitetstap.
- **Dedup-prompten har samme ferskhetsdynamikk:** når kandidat A importeres, invalideres kandidat
  B/C sine ventende dedup-svar (sammenligningsgrunnlaget vokste). Riktig, men Routine-prompten bør
  nevne at svar+submit må skje umiddelbart per kandidat.

## Gjenstående funn (nye kalibreringsjusteringer)

1. **`prep_cook_inconsistency` på garnityr-/parallellsteg:** «rist brødet mens suppen koker» og
   garnityr-hakking etter blending er naturlige prep-etter-cook-mønstre som flagges. Vurder å
   unnta garnityr-steg (isGarnish-linjer) eller la prompten kreve `cook`-kind for handling som
   skjer under tilbereding.
2. **Måleskjeer/målebeger-implikasjon:** utvid `impliedByActions` til «mål opp»-fraser uten
   eksplisitt tall i teksten (mengden ligger i `ingredientRefs`).
3. **Entall/flertall i reservestien:** ord utenfor vokabularet («suppeboller» vs «suppebolle»)
   matches med rå substring; en enkel stamme-trim (fjern -er/-ene) ville lukket gapet.
4. **`servings` uten kilde (Fase A-funn #3, fortsatt åpen):** Tzatziki-kilden oppgir ikke porsjoner;
   4 ble anslått strukturelt.

## Konklusjon

Kalibreringen virker målbart: matcher-bommene fra Fase A er borte (og disambiguering skjer
automatisk), utstyrs-støyen er redusert fra ~10 falske per oppskrift til ≤1 grensesak, og alle tre
oppskriftene nådde `needs_review` med KUN formbaserte blokkere som admin kan løse med ett klikk.
Crawle-policyen ble overholdt (kuratert frøliste, robots/rate limit, kun strukturerte fakta).
Innhentingen er nær produksjonsklar; de fire gjenstående funnene er småjusteringer, ikke
strukturelle svakheter. Neste kvalitetsport: la admin løse review-køen i UI (A3-scenarioet) og
publisere, og kjør et nytt lite crawl for å bekrefte stabiliteten.
