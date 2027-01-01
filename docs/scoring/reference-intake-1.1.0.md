# Referanseverdier for «% av anbefalt daglig inntak» (v1.1.0)

**Endret 01.01.2027 fra 1.0.0 ([#846](https://github.com/peohol/etisk-mat/issues/846)):**

- **Vitamin A** regnes og vises i RE, samme enhet som referansen. Før var innholdet i RAE, som ga omtrent halv prosent
  for grønnsaker. Kokt brokkoli har 22 µg RE og 11 µg RAE per 100 g: 200 g gir 44 µg RE, 5,9 % av 750, ikke 2,9 %.
  Helseskåren bruker fortsatt RAE og er ikke endret.
- **Salt** er høyst 5,75 g per dag, ikke 5 g. Matvaretabellens `rda.json` oppgir høyst 2,3 g natrium, og 2,3 × 2,5 = 5,75.
  Trekket for salt i helseskåren er satt ut fra 5 g og er ikke endret.

Referansedata som lar nærings­visningen vise hvor stor andel av det anbefalte daglige inntaket en
mengde utgjør, ved siden av den absolutte verdien. Se ADR 0102 for vedtaket og
`packages/scoring/src/referenceIntake.ts` for koden.

## Kilde og forbehold

- **Kilde:** Matvaretabellens «anbefalt inntak», som bygger på Helsedirektoratets «Referanseverdier
  for energi og næringsstoffer» (Nordic Nutrition Recommendations 2023).
- Matvaretabellens API (`nutrients.json`) bærer IKKE referanseverdiene; de er **manuelt transkribert**
  fra kilden (moderat sikkerhet – bør verifiseres). Dette er deterministisk referansedata, aldri
  produsert av en LLM (CLAUDE.md-prinsipp 9).
- Dette er **ikke** en validert ernæringsmedisinsk fasit, men en forklarbar pekepinn.

## Kategorier (multi-kategori fra start)

Verdiene er organisert per KATEGORI (alder/kjønn/livsfase). I v1 er kun **«Generell (18–70 år)»** fylt
ut, og den er DEFAULT. Flere kategorier legges til ved å føye en `ReferenceIntakeCategory` til lista –
konsumentene tar kategorien som parameter, så ingen kodeendring kreves. Planlagt: barn, gravide,
ammende og aldersgrupper, slik at brukeren kan tilpasse referansen.

## «Generell (18–70 år)»

Referanse-energinivå: **2250 kcal** (Helsedirektoratets vanlige voksen-referanse; NNR/Helsedir oppgir
ikke ett tall per kategori). Makroene er avledet fra dette nivået (E% → gram). Der kvinner/menn skiller
seg, brukes ett kjønnssnitt.

| Næringsstoff | Enhet | Verdi | Type | Grunnlag |
| --- | --- | --- | --- | --- |
| Energi | kcal | 2250 | energi | referansenivå voksen |
| Energi | kJ | 9420 | energi | referansenivå voksen |
| Protein | g | 84 | intervall | 15 E% (10–20 E%) |
| Fett | g | 81 | intervall | 32,5 E% (25–40 E%) |
| Mettet fett | g | 25 | grense | <10 E% |
| Karbohydrat | g | 295 | intervall | 52,5 E% (45–60 E%) |
| Sukker (totalt) | g | 90 | grense | EU-referanseinntak, Forordning (EF) 1169/2011 |
| Tilsatt sukker | g | 56 | grense | NNR <10 E% |
| Kostfiber | g | 30 | RI | ~3 g/MJ |
| Salt | g | 5,75 | grense | Helsedirektoratet, høyst 5,75 g/dag (2,3 g natrium) |
| Jern | mg | 12 | RI | kjønnssnitt (9 / 15) |
| Sink | mg | 11 | RI | kjønnssnitt (10 / 13) |
| Kalsium | mg | 950 | RI | |
| Magnesium | mg | 325 | AI | kjønnssnitt (300 / 350) |
| Kalium | mg | 3500 | AI | |
| Folat | µg | 330 | RI | |
| Vitamin B12 | µg | 4 | AI | |
| Vitamin D | µg | 10 | RI | 20 µg for >75 år |
| Vitamin C | mg | 100 | RI | kjønnssnitt (95 / 110) |
| Vitamin E | mg | 10,5 | AI | kjønnssnitt (10 / 11 mg α-TE) |
| Vitamin A | µg RE | 750 | RI | kjønnssnitt (700 / 800 µg RE) |
| Jod | µg | 150 | AI | |
| Selen | µg | 80 | AI | kjønnssnitt (75 / 90) |

**Totalt sukker** (`g_total_sugar`/`g_sugar`) måles mot **EU-referanseinntaket for sukker** (90 g/dag,
Forordning (EF) 1169/2011) – den daglige referansen for sukker på matvareetiketter, uavhengig av om
sukkeret er naturlig eller tilsatt. NNR/Helsedir setter ingen grense for *totalt* sukker, men EU-
referanseinntaket er den etablerte, kildebelagte dagsreferansen for sukker. **Tilsatt** sukker
(`g_added_sugar`) bruker den strammere NNR-grensen (<10 E%).

## Visning

- Hver næringsrad viser prosenten svakt til høyre for den absolutte verdien. Mangler en referanse for
  et stoff, vises ingen prosent (aldri en antatt 0).
- **Avrunding:** både de absolutte tallene og prosentene rundes til **to gjeldende siffer** med norsk
  desimalkomma (samme regel som ingredienslisten), f.eks. `4,2` / `35` / `1100`. `formatReferencePercent`
  beholder spesialtilfellene «<1 %» (liten, men positiv andel) og «0 %» (nøyaktig null).
- For grense-stoffene (mettet fett, tilsatt sukker, salt) leses prosenten som «andel av øvre grense».
- Oppskrifter kan veksle mellom «Per porsjon» og «Per 100 g»; samme referanse brukes i begge. Under
  overskriften står en kort undertittel «(absolutt mengde og % av anbefalt daglig inntak)», og nederst i
  tabellen krediteres kilden – **Helsedirektoratet** (referanseverdiene, `src-helsedir-referanseverdier`)
  ved siden av **Matvaretabellen** (de absolutte tallene). Begge står også i «Næringsinnhold»-gruppen på
  /kilder. Se ADR 0102 (addendum 2026-06-25).
