# Health-formel `health@1.2.1` (kalibrering)

> **Status:** IMPLEMENTERT og **AKTIV** i appen (`@etisk-mat/scoring` `healthScoreV2`/
> `recipeHealthScoreV2`; vist for ingredienser og oppskrifter, og etikk re-baseres på den).
> `health@1.2.1` **kalibrerer** de foreløpige tersklene fra `health@1.2.0` (ADR 0100) mot
> kildebelagte referanser. **Strukturen er uendret** – se [health-1.2.0.md](health-1.2.0.md) for
> delskårene, vektene, renormaliseringen og confidence-modellen. Se ADR 0101. `health@1.1.0` beholdes
> uendret som fallback for ingredienser med kun grunnleggende makrodata.

## Hva 1.2.1 endrer

KUN terskelkonstantene. Ingen endring i delskårer (A gunstig næringstetthet 35, B uheldig belastning
35, C makroprofil 20), renormalisering (over de databærende 90), confidence eller avgrensninger.

1.2.0 satte tersklene som bevisst «runde» anslag. 1.2.1 forankrer dem i **etablerte, etterprøvbare
referanser**, sanity-sjekket mot Matvaretabellen-korpuset (n = 47).

## Referanseankre

| Komponent | Terskel (1.2.1) | Kilde |
|---|---|---|
| Fiber per 100 g (full delpoeng) | 6 g | EU «høyt fiberinnhold» (Forordn. (EF) 1924/2006) |
| Fiber per 100 kcal (full delpoeng) | 3 g | EU «høyt fiberinnhold» (alt.) |
| Protein per 100 kcal (full delpoeng) | 5 g (= 20 E%) | EU «høyt proteininnhold» |
| Energitetthet «fri» under | 125 kcal/100 g | WCRF lav energitetthet |
| Salt-trekk per g (per 100 g) | 30 (rødt 1,5 g → ~45 trekk) | FSA-trafikklys |
| Mettet fett-trekk per g | 10 (rødt 5 g → 50 trekk) | FSA-trafikklys |
| Tilsatt sukker-trekk per g | 4 (rødt 22,5 g → mot taket) | FSA-trafikklys |
| Salt per porsjon-trekk per g | 30 (~1,7 g/måltid → ~51 trekk) | Helsedir ≤ 5 g/dag |

Uendret fra 1.2.0: fiber per 100 kcal (3), totalt sukker-proxy (mildere, bevisst), fiber/karbo-forhold
(0,2), belastningsvektene `{salt:1, satfat:1, sukker:1,2, energi:0,6}` og mikronæringsreferansene
(per 100 kcal, RI/20).

## Effekt (eksempler)

- 5 g fiber/100 g: fiber-delskår **50 → 83** (nærmer seg EU «høyt fiberinnhold» 6 g).
- 5 g mettet fett/100 g (FSA-rødt): mettet fett-delskår **85 → 50** (var altfor mildt før).
- 400 kcal/100 g: energitetthet-delskår **76 → 59**.

Skårene endres altså for ingredienser og oppskrifter – det er hensikten. Web re-beregner live, så
ingen datamigrasjon trengs; lagrede pipeline-skårer re-skåres via oppdateringsagenten (ADR 0068).

## Strukturert kalibrerings-provenans (ADR 0109)

«Referanseankre»-tabellen over er nå også et **strukturert, versjonert datasett**
(`packages/scoring/src/healthCalibrationProvenance.ts`, `health-calibration-provenance@1.0.0`): hvert
anker binder en terskel til kilden sin og peker på den LEVENDE konstanten i `healthV2.ts`. En test
feiler hvis dokumentert verdi ≠ kodens verdi, og en test i `@etisk-mat/sources` slår opp hver
kilde-id i kilderegisteret. Salt-per-porsjon er bundet til `src-helsedir-kostrad` (samme kilde som
Helsedir-metodikk-snapshotet, ADR 0077) og mikronæringsreferansene til `src-helsedir-referanseverdier`
+ `src-nnr-2023`. `/kilder` viser dette i klartekst. Tabellen og koden kan dermed ikke lenger sprike.

## Fortsatt foreløpig

Tersklene er heuristiske – ikke en validert medisinsk helsevurdering. De kan finkalibreres videre når
korpuset vokser (f.eks. kategorispesifikke FSA-/Nøkkelhullet-grenser, og kalibrering av
mikronæringsreferansene mot faktiske RI-tabeller).
