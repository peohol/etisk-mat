# ADR 0162: Kuratert unntaksliste for det ukuraterte Kassalapp-navnesøket

- Status: Erstattet av ADR 20261226-sdbw (navnesøket lagrer ikke lenger pris; markørlista består som flagg)
- Dato: 2026-07-03
- Bakgrunn: Fase A-funn #6 (Codex-review på PR #457); mønster fra prisbånd-eksklusjonen
  (tidl. `GLOBAL_BAND_EXCLUDE`) og prisdenylisten (ADR 0139).

## Kontekst

Prisinnhentingen fra Kassalapp (ADR 0090) har to spor: den kuraterte mappingen
(`KASSALAPP_INGREDIENT_MAP`, pinnet EAN + navnefilter) og et rent navne-søk for ingredienser uten
oppføring (auto-innhentingen `acquire-gaps` og gap-fyll-agenten, ADR 0147). Navne-søket var HELT
ufiltrert: eneste krav var at produktet kunne regnes om til kr/kg, og laveste pris vant. Dermed ble
«Kikerter 380g» stille brukt som pris for «erter» («erter» er delstreng i «Kikerter») – funn #6.
Kun akkurat erter ble punktfikset (kuratert mapping i #457); enhver FREMTIDIG ukuratert ingrediens
var fortsatt ubeskyttet.

En generell ordgrense-algoritme ble prøvd og REVERTERT i #457: substring-matchingen er bevisst –
lovlige norske sammensetninger («melk» → «Lettmelk», «løk» → «vårløk») SKAL treffe, og en
ordgrense-sjekk brøt et eksisterende, testet scenario. Skillet mellom «lettmelk ER melk» og
«kikerter er IKKE erter» er semantisk, ikke syntaktisk – det kan ikke avgjøres av en strengregel.

## Beslutning

Det ukuraterte navne-søket i `runPriceAcquire` filtreres nå av **kuraterte unntakslister** (ny
modul `packages/public-data/src/kassalapp/nameSearchExclusions.ts`), i samme ånd som
prisbånd-eksklusjonen og `exclude`-feltet i mappingen – manuelt vedlikeholdt, vokser ved
dokumenterte feiltreff, aldri en generell algoritme:

1. **`KASSALAPP_NONREPRESENTATIVE_MARKERS`** (tidligere `GLOBAL_BAND_EXCLUDE`, nå delt): markører
   for produkter som ikke er en representativ råvarepris (økologisk/premium-ytterpunkter,
   bearbeidede/sammensatte former som suppe/mos/stappe, barnemat/snacks). Uten dette kunne en
   billig tomatsuppe vinne prisvalget for «tomat». **Hard vs. myk bruk:** bånd-utvalget er MYKT
   (overekskludering snevrer bare inn grunnlaget), men navne-søkets prisvalg er en HARD port.
   Derfor bruker navne-søket en beskåret variant (`KASSALAPP_UNCURATED_SEARCH_MARKERS`) uten
   `baby`/`snack`, som også forekommer i legitime råvarenavn (babyspinat, snackstomater) –
   barnemat fanges fortsatt av merkenavnene og formene (smoothie/puffs/grøt).
2. **`KASSALAPP_FALSE_COMPOUND_EXCLUDES`**: falske sammensetninger per søkeord – produktnavn der
   søkeordet inngår som hale i et ANNET produkt (`erter` → utelukk `kikert`; `mel` → utelukk
   `melk`/`mandel`/`karamell`). En oppføring gjelder når søkenavnet inneholder nøkkelordet, men
   hoppes over hvis søkenavnet selv inneholder markøren (søk på «kikerter» treffer selvsagt
   kikerter). Samme vern gjelder søkemarkørene i punkt 1: et søkenavn som selv bærer en markør
   («grøtris», «kremost») ville ellers gitt garantert null treff.

Heller ærlig `no_match` enn en feil pris (prinsipp 9): luker unntakene bort alle treff, hentes
ingen pris – manglende pris er synlig og reparerbar (kuratert mapping/`enter_data`), en feil pris
er stille gift i skåringen.

## Konsekvenser

- Erter/kikerter-klassen er lukket for ALLE fremtidige ukuraterte ingredienser, ikke bare erter.
- Den kuraterte mappingens spor er urørt (pinnet EAN + `match`-filter + eget `exclude`).
- Prisbånd-skriptet og navne-søket deler nå ÉN kuratert markørliste (ingen drift mellom dem).
- Nye feiltreff håndteres ved å legge en linje i en av listene – med kommentar og test, som
  utstyrsvokabularet (ADR 0154).
