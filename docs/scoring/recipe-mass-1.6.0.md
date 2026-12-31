# Massen til en oppskriftslinje (recipe-mass@1.6.0)

Massen er et faktatall i gram, ikke en skår. 1.6.0 regner ris og pasta som er målt ferdig kokt, om til tørr vekt
([#932](https://github.com/peohol/etisk-mat/issues/932)). Resten er uendret fra [1.5.0](recipe-mass-1.5.0.md). Regelen er
`measuredFormOf` i [`packages/domain/src/cookedForm.ts`](../../packages/domain/src/cookedForm.ts), og parene står i
[`packages/matvaretabellen/src/cookedForm.ts`](../../packages/matvaretabellen/src/cookedForm.ts).

## Formel

    tørr vekt = kokt vekt × kcal per 100 g kokt ÷ kcal per 100 g tørr
    kokt vekt = volum × tettheten til den kokte varen, når linjen er oppgitt i volum

- Vannet gir ingen kalorier, så retten får de kaloriene den kokte varen har. Næring, klima og pris gjelder den tørre
  varen, og regnes av den tørre vekten.
- Kaloriene er fra Matvaretabellen (`pnpm --filter @etisk-mat/matvaretabellen acquire-cooked-form`), og tettheten fra
  FAO/INFOODS.
- Både tilstanden på linjen («kokt») og kildens ordlyd må si at mengden er målt kokt. «2 cups cooked rice» er kokt, mens
  «1 cup rice, cooked» er målt tørr. Tyder noe på kokt uten at det er avgjort («2 cups day-old rice», «1 cup rice
  (cooked)»), er vekten ukjent, og linjen får saken `uncertain_cooked_amount` før publisering. En agent svarer
  `measuredAs`, og en annen kontrollerer.
- Endrer redaktøren mengden, er den nye mengden målt på samme måte som den gamle.
- En mengde koden har satt (standardporsjon, vanlig pakke), er alltid tørr vekt.
- Gjelder ris (langkornet, basmati, jasmin, parboiled, naturris) og pasta (vanlig, fullkorn). Andre varer regnes som før.

## Eksempel, regnet for hånd

«2 cups cooked rice», 474 ml. Ris har 111 kcal kokt og 343 kcal tørr. Kokt ris veier 0,73 g/ml.

    474 × 0,73 = 346 g kokt
    346 × 111 ÷ 343 = 112 g tørr
    112 × 3,43 = 384 kcal   (uten omregning: 474 × 0,8 × 3,43 = 1 301 kcal)

## Usikkerhet

Kokt ris og pasta tar opp ulikt mye vann etter koketid og sort. Regnet av vanninnholdet i Matvaretabellen blir den tørre
andelen av ris 0,33 mot 0,32 her, og av pasta 0,36 mot 0,38. Tettheten til kokt ris avhenger av hvor hardt den pakkes i
målet. Naturris har ingen egen tetthet hos FAO og bruker den for vanlig kokt ris.

## Versjoner

- **[1.7.0](recipe-mass-1.7.0.md) (31.12.2026):** USDA som reserve for vekt, og egen vekt for varianter.
- **1.6.0 (28.12.2026):** ris og pasta målt ferdig kokt regnes om til tørr vekt.
- **1.5.0 (28.12.2026):** det som er blandet i strøet, følger strøet.
- **1.4.0 (28.12.2026):** store og små stykker får kildens vekt for størrelsen.
- **1.3.0 (28.12.2026):** væsken i hermetikk trekkes fra.
- **1.2.0 (28.12.2026):** bare panering som fester seg, regnes med.
- **1.1.0 (28.12.2026):** vekt oppgitt med bein eller skall regnes om.
- **1.0.0:** oppgitt masse uten korreksjon.
