# ADR 0091: Bøynings-tolerant miljø-nøkkelordmatching + herdet «miljø N/A»-gate

Status: akseptert
Dato: 2026-06-16

## Kontekst

Et demo-gjennomløp av agent-pipelinen (ADR 0086/0088/0089) publiserte en kikertgryte med en
**kunstig lav miljøskår**. To samvirkende feil lå bak, begge verifisert:

1. **Bøyningsbom i P&N-matcheren.** `suggestPooreNemecekProduct` matchet norske nøkkelord med
   `\b(stamme)\b`. Den avsluttende `\b` sperret norske bøyningsendelser: `kikert` traff «Other
   Pulses», men `kikerter` (flertall) traff **ingenting** – likeså `linser`, `bønner`, `erter`.
   Oppskrifter bruker nesten alltid bøyd form, så de fleste belgvekstene falt rett gjennom matcheren.

2. **For lempelig «miljø N/A»-regel i fullstendighets-gaten.** Gaten
   (`apps/worker/src/pipeline/ingredientReadiness.ts` → `isEnvironmentNotApplicable`) behandlet
   *enhver* ingrediens der `suggestPooreNemecekProduct(...) === undefined` som «miljø N/A» (ikke mulig
   å skaffe), og lot den passere uten miljøbevis. Det var bevisst i ADR 0089 («N/A via
   `suggestPooreNemecekProduct`, ikke en egen hull-liste»), men kombinert med (1) ble det et hull:
   «kikerter» fikk intet P&N-produkt → gaten anså miljø som N/A → retten slapp forbi **og**
   belgvekstene (~22 % av massen) telte som NULL miljøbelastning i aggregeringen (ADR 0089 bunter
   biodiversitet inn i «miljø»). For en høy-impact-ingrediens feilkategorisert som `annet` ville det
   samme hullet vært alvorlig.

Repo-eier godkjente **begge** fiksene («Fiks + herd gaten»).

## Beslutning

### 1. Bøynings-tolerant nøkkelordmatching

Nøkkelord-stammene matches nå med et avgrenset, valgfritt norsk bøyningssuffiks i stedet for en hard
`\b` rett etter stammen. Suffikset bor i `packages/domain` som
`NORWEGIAN_INFLECTION_SUFFIX = "(?:e|a|en|et|ene|er|ar|ane|r)?\\b"` (pluss en helper
`norwegianStemPattern`), og brukes av både `packages/impact/src/pooreNemecek.ts` (`KEYWORD_PRODUCT`,
hull-listen) og `packages/impact/src/biodiversityRubric.ts` (de korte kjøtt-ordene).

Mønsteret blir `\b(?:stamme1|stamme2|…)<bøyning>`. Stammen anker ordSTARTEN (`\b`), suffikset kun
ordSLUTTEN. Resultat: `kikert`→`kikerter`, `linse`→`linser`, `bønne`→`bønner`, `ert`→`erter`,
`urt`→`urter` treffer riktig.

**Hvorfor det ikke blir for vidt** (de to vaktene mot en naiv `[a-z]*`):

- **Avgrensede endelser, ikke vilkårlige bokstaver.** Bare de faktiske flertalls-/bestemt-form-
  endelsene står i settet. En stamme kan derfor ikke sluke en NY ordstamme: `kål` matcher IKKE
  `kålrot` (`rot` er ingen bøyningsendelse). Dermed bevares den betydningsbærende
  spesifikk→generell-REKKEFØLGEN i nøkkelordlistene (første treff vinner). Verifiserte
  rutings-regresjoner som holder: `kålrot`→Root Vegetables (ikke Brassicas), `sjokolade`/`kakao`→Dark
  Chocolate (ikke Milk), `melk`→Milk, `tomat`→Tomatoes, `gulrot`→Root Vegetables,
  `løk`/`hvitløk`→Onions & Leeks.
- **Genitiv-`s` bevisst utelatt.** En valgfri hale-`s` ville latt `sau` sluke `saus` og `purre` sluke
  `purres`. Ingrediensnavn brukes ikke i genitiv i oppskrifter, så vi mister ingenting reelt og
  unngår en ekte kollisjon (verifisert: uten utelatelsen mappet `saus` feilaktig til «Lamb &
  Mutton»).

Irregulære omlyd-flertall (`gulrot`→`gulrøtter`) dekkes bevisst ikke – de er sjeldne i kildedata og
ville krevd en langt videre regel. Biodiversitets-rubrikkens avskogings-stammer (soya/palme/kakao/
kaffe) beholder sin bevisste PREFIKS-matching (fanger sammensetninger som «soyabønner»,
«palmeolje»); bare de korte kjøtt-ordene (`sau`/`okse`/`ku`/`kalv`/`biff`/`storfe`) ble gjort
bøynings-tolerante, fortsatt avgrenset så `saus`/`lampe`/`kurv` ikke treffer.

Hull-listen `NO_POORE_NEMECEK_MATCH` (salt/pepper/krydder/urter/…/smør/margarin/vann) bruker samme
suffiks, så den matcher sine EGNE bøyninger (`urt`→`urter`/`urten`, `muskat`→`muskatnøtt`) men aldri
ekte mat: `bønner`/`kikerter`/`linser` er verifisert IKKE hull.

### 2. Herdet «miljø N/A»-regel: kun en kjent dokumentert-hull-liste

`packages/impact` eksporterer nå en autoritativ predikat
`isEnvironmentDocumentedHole(name: string): boolean` som tester den foldede hull-listen
(`NO_POORE_NEMECEK_MATCH`-konseptet). Gaten i `ingredientReadiness.ts` bruker denne i stedet for
`suggestPooreNemecekProduct(...) === undefined`:

```
function isEnvironmentNotApplicable(ingredient) {
  if (ingredient === undefined) return false;
  return isEnvironmentDocumentedHole(ingredient.canonicalName);
}
```

Miljø er altså N/A KUN for det kjente dokumenterte-hull-settet (salt, pepper, krydder/urter, smør/
margarin, vann – og deres bøyninger). En vare som verken er P&N-mappbar ELLER et dokumentert hull, og
mangler miljøbevis, teller nå som et ekte hull → retten PARKERES (`blocked_on_ingredients`), i stedet
for å slippe forbi og telle som null miljøbelastning. Masse-, ernærings- og vann-unntaket er uendret.

Dette ERSTATTER designvalget i ADR 0089 («N/A via `suggestPooreNemecekProduct`, ikke en egen
hull-liste»). Hull-listen er nå lastbærende på to steder (matcheren og gaten), men det er ett
autoritativt regex-konsept – ingen parallell, drivende liste.

## Konsekvenser

- **Demo-bugen lukket.** Belgvekster (kikerter/linser/bønner) mapper nå til «Other Pulses» og får
  reelle P&N-miljøbevis, så de verken parkerer i utrengsmål eller teller som null. Kikertgryta får en
  representativ miljøskår.
- **Bevisst strengere parkering.** Ingredienser som verken er P&N-mappbare eller dokumenterte hull
  (f.eks. eddik/gjær dersom de en dag dukker opp uten miljødata) PARKERER nå i stedet for å skåres
  som null miljø. Det er ønsket: en ufullstendig skår på et tomt grunnlag er verre enn en parkert
  rett som venter på data. Re-inntakbart som før (ADR 0089).
- **Hull-listen må kureres over tid.** Siden den nå avgjør N/A-vs-parkering, må nye ærlige hull
  legges til bevisst i `NO_POORE_NEMECEK_MATCH`. Det er en liten, eksplisitt liste – tryggere enn den
  forrige implisitte «alt P&N ikke kan mappe»-regelen.
- **Bredere, korrekt dekning.** Bøynings-toleransen gjør at flere ekte ingredienser (i flertall/
  bestemt form) treffer riktig P&N-/biodiversitetskategori, uten å løsne rutingen.

## Referanser

- Bygger på og JUSTERER ADR 0089 (fullstendighets-gaten): N/A bestemmes nå av en eksplisitt
  dokumentert-hull-liste, ikke av fravær av P&N-treff.
- ADR 0088 (auto-innhenting matcher på det norske, diakritikk-foldede navnet) – samme matcher som nå
  også er bøynings-tolerant.
- ADR 0074 (P&N-miljølaget og listen over ærlige hull), ADR 0076 (biodiversitet buntet i «miljø»).
- Utløst av et demo-gjennomløp som publiserte en kikertgryte med kunstig lav miljøskår.
