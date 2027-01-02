# ADR 20261226-csfr: Feil ingrediens og manglende linje blir saker som kan rettes

- Status: Akseptert
- Dato: 2026-12-26
- Bygger på: ADR 0102/0103 (saker fra kjøringen), ADR 0117 (velge ingrediens), ADR 0181 (saker i agentkøen),
  ADR 0184 (mengder etter avgjorte regler)
- Saker: [#769](https://github.com/peohol/etisk-mat/issues/769),
  [#787](https://github.com/peohol/etisk-mat/issues/787)

## Kontekst

Agentene løser saker som kjøringen har funnet. Det kjøringen er sikker på eller ikke ser, gir ingen sak:

- Serranochilien i salsa var koblet til jalapeño med høy sikkerhet. Skeptikeren skrev at det var galt, men
  det ble bare en merknad.
- Oljen brødet i gazpacho stekes i, står bare i kildens trinn. Den kom aldri på ingredienslisten, og ingen
  handling kunne legge til en linje.

## Beslutning

1. **Skeptikerens funn om feil kobling blir en sak på linjen.** Skeptikeren får se kildelinjen bak hver
   ingrediens og oppgir `linePosition` på funnet (`merge_identitet`). Koden lager en
   `uncertain_ingredient_match`, som før løses med `choose_match`. En kobling som er kontrollert
   (`confirmedIngredientId`), gir ikke ny sak.
2. **Et steg som steker i fett ingen linje i steget dekker, blir en sak** (`missing_ingredient`). Koden finner
   det i de strukturerte stegene. Det er en advarsel, for steget kan mene fett som alt er i pannen.
   Fett til å smøre en form eller et brett, og steking i ovn, gir ingen sak. Det blir én sak per oppskrift, for
   stegene skrives på nytt ved hver kjøring, og en avvisning må overleve det.
   Finnes saken på nytt etter at en linje er lagt til, trenger den en ny beslutning.
   **Tillegg 2027-01-02 ([#1143](https://github.com/peohol/etisk-mat/issues/1143)):** det samme gjelder et steg som
   steker mat i panne uten at fett er nevnt. Steget gir ingen sak når maten eller pannen har vært i et steg med fett
   før, ved slippbelegg eller tørr panne, eller når steget sier at maten stekes i sitt eget fett. Sier kilden bare at
   maten stekes («sautéed plantains»), siterer agenten de ordene, og mengden regnes ut etter regelen for stekefett
   (ADR 0184 pkt. 13). Fettet er et nøytralt fett regelen gjelder, og linjen viser at mengden er et anslag. Av 67
   oppskrifter fikk to en ny sak: picadillo og speilegg.
3. **`add_ingredient` legger til linjen.** Ingrediensen må finnes, delen må finnes i oppskriften, og kildens ord må
   stå ordrett i ingredienslisten eller trinnene. Mengden må stå der, eller regnes ut av koden etter en
   avgjort regel (ADR 0184). Teller kilden fedd, skiver eller pakninger, må enheten følge med (`countedUnit`), så to
   fedd hvitløk ikke blir to hele. Det som er tatt ut etter en vurdering, legges ikke til igjen. Linjen legges sist, så
   de andre linjene beholder posisjonen, og stegene lages på nytt.
4. **`choose_match` kan ta med sorten** (`variety`, «serrano») når ingrediensen er mer generell. Den må stå i
   kildelinjen og vises først i notatet. Ingrediensen må finnes; ellers avvises forslaget.
5. **«Valgfri» leses av kildelinjen** for linjer med mengde. Det gjelder bare visningen: linjen teller likt i skårene
   (ADR 0173).
6. **Begge sakstypene kan avgjøres for publiserte oppskrifter,** som manglende vekt og stekefett.

Rollene, den uavhengige kontrollen og publiseringsporten er de samme som før: agentene svarer bare på saker
kjøringen har funnet. At en agent selv kan melde en feil kjøringen ikke har sett, ville vært en ny fullmakt.
Peder ble spurt og valgte å beholde dagens grense (26.12.2026).

## Konsekvenser

- Saken koden finner i gazpacho, er lagt inn i samme PR. En publisert oppskrift kan ikke kjøres på nytt uten en løst
  sak. Funnet skeptikeren alt hadde skrevet om salsa, legges inn når den pågående kjøringen av salsa er ferdig.
- Skeptikeren er en modell og kan overse en feil kobling. Stekefettet finnes av koden.
- Revisjonsloggen i databasen manglet `accept_unspecified` og `set_servings` i lista over lovlige handlinger, så
  de beslutningene ble lagret uten rad i loggen. Migrasjonen retter lista for begge tabellene.
