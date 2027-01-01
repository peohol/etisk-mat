# Mest for pengene (value-for-money@1.0.0)

Sorteringen «Mest for pengene» løfter retter med høy etikkskår og lav pris. Den erstatter
«Etikk per krone», «Helse per krone», «Miljø per krone» og «Dyrevelferd per krone» ([ADR 20261231-n7bt](../adr/20261231-n7bt-sorteringen-mest-for-pengene.md)). Tallet brukes bare til
rekkefølgen og vises aldri.

## Modell

```
prisskår = 100 / (1 + (P / P50)^k)
samlet   = etikkskår^w × prisskår^(1 − w)
```

P er kroner per porsjon. Parameterne står ett sted, `VALUE_FOR_MONEY_PARAMETERS` i
[`packages/scoring/src/valueForMoney.ts`](../../packages/scoring/src/valueForMoney.ts):

| Parameter | Verdi | Betydning |
| --- | --- | --- |
| `ethicsWeight` (w) | 0,80 | Etikkskårens vekt. Prisen har resten |
| `midpointNok` (P50) | 40 kr | Prisen som gir prisskåren 50 |
| `steepness` (k) | 2 | Hvor bratt prisskåren faller rundt midtpunktet |

Et geometrisk middel gjør at en rett må være god på begge deler. Prisskåren flater ut når maten er billig. Helse
teller bare gjennom etikkskåren, som brukes akkurat slik den er.

Regneeksempel: etikk 80 og 40 kr gir 80^0,8 × 50^0,2 = 33,30 × 2,19 = 72,8.

## Regler

- **Hele måltider sammenlignes** (Peders svar 01.01.2027, [reglene](../plans/hele-maltider.md)). Har en hovedrett et standardtilbehør, regnes etikkskåren og
  prisen av retten og tilbehøret sammen, med de samme formlene. Ellers taper en gryte som spises med ris, mot en der risen er en linje.
  Alternativene teller ikke. Skårene og prisen som vises på kortet og i oppskriften, er fortsatt rettens egne. Ved innføringen flyttet
  karrigryten seg fire plasser (8 til 4, med erter), og ingen av de andre 22 hovedrettene mer enn to. De tre øverste er de samme rettene.
- **Pris per porsjon**, ikke avrundet. Er et kcal-mål valgt, brukes prisen for den skalerte porsjonen, med energien i tilbehøret. Mangler retten
  energitall da, får den ingen verdi.
- **Ukjent pris er ikke gratis.** Mangler, er 0 eller er ugyldig: ingen verdi. Det samme gjelder når en ingrediens med
  oppgitt mengde er uten pris, også når resten dekker over 90 % av vekten og prisen ellers vises
  (`comparableNokPerServing`). Varer uten oppgitt mengde («etter smak») har ingen pris å savne.
- **Uten etikkskår:** ingen verdi.
- Retter uten verdi står nederst i begge retninger. Retter med foreløpig etikkskår (sikkerhet under 0,2) står rett over
  dem, som i de andre sorteringene.
- **Full presisjon i rekkefølgen.** De andre sorteringene bruker de viste, avrundede tallene. Her finnes ikke noe vist
  tall. Forklaringen under valget sier at prisene er anslag og at små forskjeller betyr lite.
- Helt like retter ordnes etter tittel.

Nettstedet, forsiden og brukerens egen KI-agent bruker alle `sortRecipes` i `apps/web/src/lib/recipe-list.ts`. Beregningen
i `packages/scoring` er uavhengig av appen og kan brukes av en senere menymotor.

## Hvorfor disse parameterne

Første forslag var 75 %, 30 kr og k 2. Simuleringen på de 38 rettene på nettstedet
([rapport](value-for-money-simulation.md)) viste at prisen da styrer mer enn etikken. Vekten 25 % sier lite alene:
prisskåren varierer mye mer mellom rettene enn etikkskåren (44–86), og sto for 60 % av forskjellene.

| | 75 %, 30 kr, k 2 | 80 %, 40 kr, k 2 (valgt) | 80 %, 40 kr, k 1,5 |
| --- | --- | --- | --- |
| Prisens del av forskjellene | 60 % | 40 % | 34 % |
| Retten med minst 15 poeng bedre etikk havner lavest | 8 av 232 par | 2 av 232 | 1 av 232 |
| Etikkpoeng som oppveier 5 → 10 kr | 1,8 | 0,8 | 1,3 |
| 10 → 20 kr | 6,4 | 2,9 | 3,3 |
| 20 → 40 kr | 17,0 | 8,7 | 7,2 |
| 40 → 80 kr | 30,1 | 18,0 | 12,3 |
| Plassen til auberginepannen (etikk 86, 31 kr) | 19 | 12 | 12 |

- **80 % og 40 kr** lar etikken lede, og gir en vanlig middag til rundt 30 kr med svært høy etikk en reell sjanse.
- **k 2** framfor 1,5 fordi en rett som alt er billig, da vinner mindre på å bli enda billigere.
- **P50 er begrunnet som et kronebeløp**, ikke som medianen i dagens bibliotek (24 kr). For fire personer koster 20 → 40 kr
  80 kr mer og oppveies av 9 etikkpoeng, og 40 → 80 kr koster 160 kr mer og oppveies av 18. Det er et skjønn, uten kilde.
- **Robust:** litt andre parametere flytter rettene under én plass i snitt, og ni av de ti øverste er de samme. De fire
  øverste hovedrettene er de samme for alle kombinasjoner med etikk 70–80 % og P50 30–40 kr.

Kunnskap regnet rangeringen på nytt i et eget skript og støtter valget
([#1023](https://github.com/peohol/etisk-mat/issues/1023)). I 100 000 tilfeldige par med etikk 40–90 og pris 5–100 kr ble
13 % av de tydelige etikkforskjellene snudd med første forslag, og 4 % med de valgte parameterne.

## Resultat

- Sju av de ti øverste er de samme som ved ren etikksortering. Koshary, timatim fitfit og bruschetta kommer inn, og
  gazpacho, pasta med svarte bønner og auberginepannen havner like bak.
- Med «Etikk per krone» lå bruschetta først, pannekaker på 2. og bananbrød på 4. plass. Nå ligger de på 10., 20. og 24.
- Salsa, pico de gallo og grønnsaksuppe ligger øverst på grunn av etikkskåren. Forsiden viser derfor bare hovedretter.

## Prøvd og valgt bort

- **Pris per 500 kcal** løfter pannekaker, bananbrød og bruschetta og skyver grønnsaksrettene langt ned.
- **Eget midtpunkt for hovedretter** gir nesten samme topp og én parameter til.
- **k 3** lar 40 → 80 kr koste 32 etikkpoeng, så dyrere retter nesten ikke kan ta det igjen.

## Begrensninger

- Porsjonstallet betyr mest: halvt porsjonstall flytter en rett 4–5 plasser i snitt, og på det meste 13. 19 retter har
  anslått porsjonstall eller et intervall.
- Prisene er anslag. Innenfor sitt eget prisspenn kan pasta med svarte bønner ligge fra 8. til 19. plass.
- 38 retter er lite, og bare ti har kjøtt eller fisk eller er uten sikkert kostmerke.
- Simuleringen gir risretten med tofu litt lavere skår enn nettstedet
  ([#942](https://github.com/peohol/etisk-mat/issues/942)). Den bytter derfor plass med fiskegryten.
- Noen retter med svakere helse har høy etikkskår. Det gjelder etikkmodellen og hører til
  [#1024](https://github.com/peohol/etisk-mat/issues/1024). Prisfunksjonen skal ikke kompensere for det.

**Vurder parameterne på nytt** når matprisene har steget merkbart (P50 er i 2026-kroner), når biblioteket har vokst mye,
eller når etikkmodellen endres.

## Kjøre simuleringen på nytt

1. Oppdater grunnlaget med `pnpm fasit:sjekk` og eksportene den peker på ([fasit/README.md](fasit/README.md)). Rapporten
   bruker bare committede filer, så samme grunnlag gir samme rapport.
2. `pnpm verdi:simuler` skriver rapporten på skjermen. Prøv andre tall med `--etikk 0.75 --p50 30 --k 2`.
3. Endres parameterne: bump `FORMULA_VERSIONS.valueForMoney`, skriv en ny versjon av dette dokumentet og lag rapporten på nytt med
   `pnpm verdi:simuler --ut docs/scoring/value-for-money-simulation.md`. En test krever at rapporten gjelder de valgte
   parameterne.
