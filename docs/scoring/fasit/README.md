# Fasit for hele oppskrifter

Uavhengig utregnede fasitverdier for de publiserte oppskriftene (sak
[#602](https://github.com/peohol/etisk-mat/issues/602), prinsippet «Uavhengig fasit» i AGENTS.md).
Dev bruker dem i tester for hele oppskrifter ([#603](https://github.com/peohol/etisk-mat/issues/603)).

| Oppskrift | Fil | Porsjoner | Hvorfor den er med |
|---|---|---:|---|
| Tzatziki | [tzatziki.md](tzatziki.md) | 4 | ml, ss, ts, fedd og stk, valgfri linje, manglende priser |
| Gresk salat med vannmelon og feta | [gresk-salat.md](gresk-salat.md) | 2 | g, ml, ts, halv stk, datalån (rødløk), AGRIBALYSE-fallback |
| Speilegg | [speilegg.md](speilegg.md) | 1 | enkleste stk-tilfelle, animalsk vare, ingen pris |

Dette er de tre oppskriftene som er publisert per 2026-12-13. Rød linsesuppe og falafel, som saken
foreslo, er ikke publisert. Maskinlesbare verdier per linje og per porsjon:
[`fasit-verdier.json`](fasit-verdier.json).

## Slik er fasiten laget

1. Ingredienslinjene er hentet fra den publiserte oppskriften (agent-API-et `get_recipe`).
2. Hver mengde er regnet om til gram med Matvaretabellens porsjonsmål (tetthet fra «1 dl = X g»,
   ellers skjemål; standardvekt fra «stk»/«fedd») og de vedtatte reglene: valgfrie linjer med mengde
   telles (ADR 0171), datalån (ADR 0130), klima «ikke aktuelt» for salt, vann og tørket krydder
   (regel a76136bb).
3. Næring, klima og pris er lest direkte fra kildefilene (Matvaretabellen-snapshot, Poore & Nemecek
   S2-regnearket, AGRIBALYSE 3.2-regnearket, Kassalapp-snapshot og prisrader), ikke fra appens
   kode eller resultat. Bidrag = gram × verdi per gram; per porsjon = sum ÷ porsjoner.
4. Først etterpå er appens resultat regnet med appens egen kode og sammenlignet.

## Funn

Næring og masse stemmer på alle tre oppskriftene. Avvikene gjelder klima og pris:

| Avvik | Oppskrift | Hva fasiten mener | Sak |
|---|---|---|---|
| Klima merkes «minstemål» selv når bare «ikke aktuelt»-linjer mangler | Gresk salat | Komplett, uten merknad | [#620](https://github.com/peohol/etisk-mat/issues/620) (Dev) |
| Pris vises som beløp når 90 % av massen mangler pris | Tzatziki | «Mangler» til yoghurt og agurk har pris | [#621](https://github.com/peohol/etisk-mat/issues/621) (Dev) |
| Balsamico bruker eplecidereddik som klimaproxy, selv om AGRIBALYSE har en egen rad | Gresk salat | 0,96 kg CO2e/kg (11091). Utgjør 0,0045 kg per porsjon | [#622](https://github.com/peohol/etisk-mat/issues/622) (Dev) |
| Manglende og lite representative priser | Alle | Pris for yoghurt, agurk og egg. Vanlig balsamico og feta | [#623](https://github.com/peohol/etisk-mat/issues/623) (Kunnskap) |

## Vedlikehold

Fasiten gjelder kildeversjonene som står i hver fil. Når en kilde, en mapping eller en pris byttes,
regnes den berørte linjen ut på nytt for hånd fra kilden, og fila og JSON-en oppdateres i samme PR.
Fasiten skal aldri oppdateres ved å kopiere appens resultat.
