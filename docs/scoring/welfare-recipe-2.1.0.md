# Rettens dyrevelferd `welfare-recipe@2.1.0`

> Gjeldende dokument for ingredienser som mangler velferdsdata og for sammensatte varer (#756,
> ADR 20261226-vn22). Potensmiddelet og resten av reglene er uendret og står i
> [`recipe-aggregation-2.0.0.md`](recipe-aggregation-2.0.0.md). Vekter, eksponenter og tak er uendret.

`c` er kalorier og `v` dyrevelferd. Retten får `V = 100 · (Σ c·√(v/100) / Σ c)²`, der planter har `v = 100`.

## 1. Sammensatte varer (`welfare-composite@1.0.0`)

Kommer andelen `a` av varens kalorier fra et kjent dyr med skår `v`, får varen
`100 · ((1 − a) + a·√(v/100))²`. Skåren blir den samme som om varen ble laget fra bunnen i retten.

Andelen regnes med et sporstoff: sporstoffet i varen delt på sporstoffet i den animalske råvaren gir gram råvare
per 100 g. Varens sikkerhet er den laveste av dyrets og andelens.

| Vare | Sporstoff | Utregning (Matvaretabellen) | Andel | Sikkerhet |
| --- | --- | --- | --- | --- |
| Majones | Protein, som nesten bare kommer fra eggeplommen | 1 g / 16 g (08.009 og 02.003) = 6,25 g eggeplomme, 20,1 av 705 kcal | 2,8 % (1,4–4,3 %, proteinet er oppgitt i hele gram) | 0,5 |
| Challah | Kolesterol, fordi planter ikke har det, mens mel har mye protein | 160 mg / 319 mg (brioche 05.501 og egg 02.001) = 50,2 g egg, 74,7 av 435 kcal | 17,2 % | 0,3 |

Tabellen har ikke challah, så andelen er lånt fra brioche, det nærmeste brødet med egg (#928). Kolesterolet fra
smøret i brioche er regnet som egg, så andelen er heller for høy. Varedeklarasjonene på tre briochebrød
tilsvarer 5–11 %, men butikkilden er bare godkjent for pris og brukes ikke i skåren.

En ny vare legges til i `COMPOSITE_FOODS` med matvarekodene, sporstoffet og eventuelt `standIn`. Tallene hentes med
`pnpm --filter @etisk-mat/matvaretabellen acquire-animal-share`.

**Ukjent andel:** hele varen teller som animalsk, og leseren får vite at skåren kan være for lav
(`isPartlyAnimal`). Varer som bare er animalske, som honning og gelatin, får ikke den merknaden.

## 2. Lite utslag: regnet uten

Alle ingrediensene uten data måles samlet. Retten regnes *uten* dem (ute av teller og nevner) og i *verste
fall* (de får 1 av 100). Nedgangen er `(uten − verst) / uten`. Er den under 5 % for både dyrevelferd og etikk
(med etikkens tak i begge utregningene), brukes *uten*. Kan etikken ikke regnes fordi helse eller miljø mangler,
avgjør dyrevelferden alene. Sikkerheten ganges med `1 − kaloriandelen som er holdt utenfor`.

## 3. Ellers: lånt skår

| Gruppe | Når | Kildedyr | Median |
| --- | --- | --- | --- |
| Egg og melk | `animalOriginOf` er `vegetarian` | verpehøne 62, melkeku 58,5, sau 57,9, geit 56,75 | 58,2 |
| Kjøtt | `non_vegetarian` eller `uncertain` | sau og lam 57,9, geit 56,75, storfe 51,75, gris 49,45, slaktekylling 46,5, kalkun 45, and 36,55 | 49,45 |

Dyr med samme rubrikk teller én gang. Medianen regnes av rubrikkene (kjøtt var 47,975 før storfe fikk egen
rubrikk, #760). Fisk er ikke med, fordi den alltid får
skår av den strenge modellen. Sikkerheten følger regelen for lånt næring (`× 0,6`, høyst 0,4) på den laveste
sikkerheten i medianen, nå 0,18. Mangler alle ingrediensene data, lånes det alltid.

## 4. Ukjent vekt eller kalorier

Da kan utslaget ikke måles, og retten er «Ikke vurdert». Pynt, stekefett og «etter smak» holdes utenfor som før.

## Fasit

Regnet for hånd i #756, uavhengig av koden (`packages/scoring/src/welfareGap.test.ts`):

| Rett | Trinn | Dyrevelferd | Etikk |
| --- | --- | --- | --- |
| Timatim fitfit (honning 6,41 % av kaloriene) | 3 | 96,99 | 81,01 |
| Coleslaw (majones 52,57 % av kaloriene) | 1 | 99,36 | 86,00 |
| Fiskegryte med 160 g challah (408 av 1900 kcal, resten 64,13) (#928) | 1 | 69,85 | |
| Samme rett uten kjent eggandel | 3 | 62,83 | |
