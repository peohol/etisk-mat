# Forslag: Helseskår `health@1.0.0` (ingrediensnivå)

> **Status:** GODKJENT og IMPLEMENTERT (struktur/vekter). Se spesifikasjonen i
> `../health-1.0.0.md` og ADR 0032. To av fem delskårer har datagrunnlag i dag; de tre øvrige er
> stubbet til egne bevistyper innføres. Dette forslaget beholdes som begrunnelse/historikk.

## Mål og skala

Skala `[1, 100]`, der **100 = svært gunstig i et vanlig kosthold på befolkningsnivå**. Skåren beregnes
per `100 g`, per `100 kcal` og per realistisk servering; den publiserte ingrediensskåren er en
sammensetning av disse tre (se «Åpne spørsmål»).

## Foreslåtte delskårer

| Delskår | Vekt | Hva den måler |
| --- | ---: | --- |
| Næringstetthet | 30 | Gunstige næringsstoffer per energi og per spiselig mengde |
| Uheldig belastning | 25 | Natrium, tilsatt sukker, mettet fett, energitetthet der relevant |
| Matrise og prosessering | 15 | Hele råvarer, fermentering; ultrabearbeiding som **modererende** faktor |
| Biotilgjengelighet og interaksjoner | 10 | Hem-/ikke-hemjern, fytat, oksalat, vitamin C-effekt, kalsium/sink |
| Utfallsdata for matgruppen | 20 | Samlet epidemiologisk og retningslinjebåret signal for matgruppen |

Begrunnelse (founding-prompt + NNR 2023): NNR legger stor vekt på faktiske helseutfall, og
absorpsjonshemmere kan være relevante i spesifikke måltidskontekster – men antinæringsstoffer skal
**ikke** få for stor plass, ellers straffes belgvekster, nøtter og fullkorn urettferdig.

## Prinsipielle valg

- **Ultraprosessering er en modererende faktor, ikke en hovedakse.** Moderat straff når prosessering
  *sammenfaller med* dårlig næringsprofil/uheldig matrise; NOVA-lignende klassifisering skal ikke
  dominere skåren (BMJ-paraplygjennomgang viser assosiasjoner, men kategorien er heterogen).
- **Rene søtningsmidler, rent fett og rene smaksforsterkere** kan få lave skårer selv om de i små
  mengder passer i gode retter.
- **Fisk og meieri** må kunne reflektere både viktige næringsstoffer og samtidige ulemper, avhengig av
  variant og bearbeiding.

## Datakilder (kildehierarki)

1. Matvaretabellen (primær norsk komposisjon)
2. NNR 2023 og andre nordiske/europeiske autoritative kilder (utfall, anbefalinger)
3. USDA FoodData Central (public domain; variasjon, husholdningsmål)
4. FAO/INFOODS, EuroFIR (standardisering, reserve)
5. Deretter høykvalitets faglitteratur

Hver delskår knyttes til `EvidenceItem` med `valueBasis` og kilde; ingen påstand uten belegg.

## Confidence

Settes etter rubrikken i `principles.md`: kildekvalitet × dekning (hvor mange av de fem delskårene som
faktisk er belagt) × samsvar mellom kilder. Lav dekning → lav confidence → holdes utenfor publisering.

## Åpne spørsmål til repo-eier

1. **Godkjenner du de fem delskårene og vektene (30/25/15/10/20)?** Eller vil du justere balansen
   (f.eks. mer på utfallsdata, mindre på biotilgjengelighet)?
2. **Hvor hardt skal ultraprosessering veie** når den sammenfaller med dårlig profil – liten (−5),
   moderat (−10) eller større justering innenfor «Matrise og prosessering»-delen?
3. **Antinæringsstoffer:** enig i at de kun brukes når evidensen er sterk og relevant, og aldri nok til
   å gjøre en ellers gunstig råvare ugunstig?
4. **Sammensetning av de tre basisene** (per 100 g / per 100 kcal / per servering): likt vektet snitt,
   eller skal én dominere for den publiserte skåren?
5. **Næringsprofil-komponenter:** skal vi bruke NRF-indeks / Nutri-Score / WHO-modellen som
   *delkomponenter* (ikke fasit), slik founding-prompten foreslår?

## Hva implementering krever (etter godkjenning)

- ADR + `health@1.0.0` i `versions.ts`.
- Utvide `EvidenceValueUnit` med nødvendige næringsstoff-enheter (egen migrasjon, som for 0.2.0).
- Funksjon i `@etisk-mat/scoring` med `ScoreExplanation` (brukte/manglende variabler) og confidence.
- Tester på ingrediensnivå før oppskriftsaggregering kobles på.
