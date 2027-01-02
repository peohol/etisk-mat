# Uavhengig fasit for hele oppskrifter

Fasitfilene her er regnet ut for hånd fra kildetallene, uten å lese appens resultat (AGENTS.md,
«Uavhengig fasit»; issue #603, fasitverdier fra Kunnskap i #602). Testen
`apps/web/src/lib/recipe-fasit.test.ts` kjører appens vanlige oppskriftsberegning på hver fil og
feiler med linje, fasitverdi, appens verdi og fasitens utregning når noe avviker mer enn toleransen.
CI kjører testen når fasiten, beregningen, mengdedata, priser, klimabevis eller oppskriftene endres.

## Status

Testen leser JSON-filene. Markdown-filene viser Kunnskaps utregning steg for steg og er forklaring;
tallene står bare i JSON-en.

| Oppskrift | Fasit (testes) | Utregning | Innhold |
| --- | --- | --- | --- |
| Tzatziki | [tzatziki.json](tzatziki.json) | [tzatziki.md](tzatziki.md) | gram (Dev); næring, klima og pris per linje og porsjon (Kunnskap) |
| Gresk salat med vannmelon og feta | [gresk-salat-med-vannmelon-og-feta.json](gresk-salat-med-vannmelon-og-feta.json) | [gresk-salat.md](gresk-salat.md) | alt (Kunnskap) |
| Speilegg | [speilegg.json](speilegg.json) | [speilegg.md](speilegg.md) | alt (Kunnskap) |
| Frittata med asparges | [frittata-med-asparges.json](frittata-med-asparges.json) | [frittata-med-asparges.md](frittata-med-asparges.md) | alt (Kunnskap) |
| Italiensk kyllinggryte med tomat og sopp | [italiensk-kyllinggryte-med-tomat-og-sopp.json](italiensk-kyllinggryte-med-tomat-og-sopp.json) | [italiensk-kyllinggryte-med-tomat-og-sopp.md](italiensk-kyllinggryte-med-tomat-og-sopp.md) | alt (Kunnskap) |
| Kikertgryte med squash og peanøttsmør | [kikertgryte-med-squash-og-peanottsmor.json](kikertgryte-med-squash-og-peanottsmor.json) | [kikertgryte-med-squash-og-peanottsmor.md](kikertgryte-med-squash-og-peanottsmor.md) | alt (Kunnskap) |
| Sprø ovnsbakt laks med panko | [spro-ovnsbakt-laks-med-panko.json](spro-ovnsbakt-laks-med-panko.json) | [spro-ovnsbakt-laks-med-panko.md](spro-ovnsbakt-laks-med-panko.md) | alt (Kunnskap) |
| Karrigryte med potet og kikerter | [karrigryte-med-potet-og-kikerter.json](karrigryte-med-potet-og-kikerter.json) | [karrigryte-med-potet-og-kikerter.md](karrigryte-med-potet-og-kikerter.md) | alt (Kunnskap) |
| Pasta med svarte bønner, mais og tacokrydder | [pasta-med-svarte-bonner-mais-og-tacokrydder.json](pasta-med-svarte-bonner-mais-og-tacokrydder.json) | [pasta-med-svarte-bonner-mais-og-tacokrydder.md](pasta-med-svarte-bonner-mais-og-tacokrydder.md) | alt (Kunnskap) |
| Fiskegryte med potet, paprika og tomat | [fiskegryte-med-potet-paprika-og-tomat.json](fiskegryte-med-potet-paprika-og-tomat.json) | [fiskegryte-med-potet-paprika-og-tomat.md](fiskegryte-med-potet-paprika-og-tomat.md) | alt (Kunnskap) |
| Ris med tofu, mandler og cashewnøtter | [ris-med-tofu-mandler-og-cashewnotter.json](ris-med-tofu-mandler-og-cashewnotter.json) | [ris-med-tofu-mandler-og-cashewnotter.md](ris-med-tofu-mandler-og-cashewnotter.md) | alt (Kunnskap) |
| Koshary med ris, linser, makaroni og tomatsaus | [koshary-med-ris-linser-makaroni-og-tomatsaus.json](koshary-med-ris-linser-makaroni-og-tomatsaus.json) | [koshary-med-ris-linser-makaroni-og-tomatsaus.md](koshary-med-ris-linser-makaroni-og-tomatsaus.md) | alt (Kunnskap) |
| Spagetti med laks, fløtesaus og dill | [spagetti-med-laks-flotesaus-og-dill.json](spagetti-med-laks-flotesaus-og-dill.json) | [spagetti-med-laks-flotesaus-og-dill.md](spagetti-med-laks-flotesaus-og-dill.md) | alt (Kunnskap) |
| Frikadeller av storfe og svin | [frikadeller-av-kalv-og-svin.json](frikadeller-av-kalv-og-svin.json) | [frikadeller-av-kalv-og-svin.md](frikadeller-av-kalv-og-svin.md) | alt (Kunnskap) |
| Ris med svarte bønner, tomat og chili | [ris-med-svarte-bonner-tomat-og-chili.json](ris-med-svarte-bonner-tomat-og-chili.json) | [ris-med-svarte-bonner-tomat-og-chili.md](ris-med-svarte-bonner-tomat-og-chili.md) | alt (Kunnskap) |
| Ovnsbakt laks med chilisaus, ris og grønnsaker | [ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker.json](ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker.json) | [ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker.md](ovnsbakt-laks-med-chilisaus-ris-og-gronnsaker.md) | alt (Kunnskap) |
| Auberginepanne med kikerter og brokkoli | [auberginepanne-med-kikerter-og-brokkoli.json](auberginepanne-med-kikerter-og-brokkoli.json) | [auberginepanne-med-kikerter-og-brokkoli.md](auberginepanne-med-kikerter-og-brokkoli.md) | alt (Kunnskap) |
| Kylling i folie med appelsin, spinat og cherrytomater | [kylling-i-folie-med-appelsin-spinat-og-cherrytomater.json](kylling-i-folie-med-appelsin-spinat-og-cherrytomater.json) | [kylling-i-folie-med-appelsin-spinat-og-cherrytomater.md](kylling-i-folie-med-appelsin-spinat-og-cherrytomater.md) | alt (Kunnskap) |
| Ovnsbakt lysing med urter og pinjekjerner | [ovnsbakt-lysing-med-urter-og-pinjekjerner.json](ovnsbakt-lysing-med-urter-og-pinjekjerner.json) | [ovnsbakt-lysing-med-urter-og-pinjekjerner.md](ovnsbakt-lysing-med-urter-og-pinjekjerner.md) | alt (Kunnskap) |
| Falafel | [falafel.json](falafel.json) | i fila | gram per linje (Dev) |
| Rød linsesuppe | [rod-linsesuppe.json](rod-linsesuppe.json) | i fila | gram per linje (Dev) |

Hele måltider, med tilbehør, har [egen fasit](hele-maltider/README.md).

Kunnskap valgte tzatziki, gresk salat og speilegg fordi de er publisert i databasen per 13.12.2026.
Falafel og rød linsesuppe er publisert i fil-korpuset; fasiten låser linjene, så den gjelder uansett.

## Format

Én JSON-fil per oppskrift, `<slug>.json`, validert mot `RecipeFasit` i
`packages/domain/src/recipeFasit.ts`.

- `recipeSlug`, `preparedBy` (hvem og når), `sources` (kilder og versjoner), `servings`.
- `tolerance`: standardtoleranse, f.eks. `{ "relative": 0.01 }` (1 %). En verdi godtas når
  |app − fasit| ≤ største av relativ × fasit og `absolute`. Hver verdi kan ha egen `tolerance`.
- `lines`: én per oppskriftslinje, i samme rekkefølge som oppskriften.
  - `line`: linjen slik den sto da fasiten ble regnet ut (samme felt som i `data/pipeline/recipes/`).
    Testen regner på akkurat disse linjene. Er oppskriften publisert på nettstedet, krever testen også at
    linjene er de leseren får ([`grunnlag/oppskrifter.json`](grunnlag/oppskrifter.json)).
  - `grams`: linjens masse.
  - `values` (valgfritt): linjens bidrag til hele oppskriften (ikke per porsjon).
- `perServing` (valgfritt): tall per porsjon.
- `completeness` (valgfritt): `nutrition`, `environment`, `price` er `true` når alle linjer har data,
  `false` når tallet er en delsum (appen viser da et forbehold).
- `notes` (valgfritt): avvik, begrensninger og åpne spørsmål.
- `knownDeviation` (valgfritt, på en verdi eller i `completeness`): `{ "issue": "#622", "description": … }`
  når fasiten er riktig, men appen regner annerledes og en åpen sak skal rette det. Testen krever da at
  appen fortsatt avviker og skriver avviket i loggen; når saken er rettet, feiler testen til markøren
  fjernes. Bruk det aldri uten en åpen sak.

En forventet verdi er enten et tall med kilde og utregning:

```json
{
  "value": 1.8,
  "source": "Matvaretabellen 06.120 «Dill, rå»: 1 dl = 12 g",
  "calculation": "1 ss = 15 ml; 15 ml × 12 g ÷ 100 ml = 1,8 g"
}
```

eller «mangler» (appen skal ikke vise et tall, og aldri 0):

```json
{ "missing": true, "reason": "ingen kildebelagt stk-vekt" }
```

Nøkler i `values` og `perServing` er de samme enhetene som bevisene bruker: `kcal`, `g_protein`,
`g_fat`, `g_saturated_fat`, `g_carbohydrate`, `g_sugar`, `g_fiber`, `g_salt`, mikronæring som
`mg_iron`, miljø som `kg_co2e` og `m2_land`, og pris `nok`, `nok_low`, `nok_high` (kroner). Kr per
porsjon vises avrundet til 0,1 kr, så pristall per porsjon godtas alltid innenfor ±0,05 kr.

## Regler for fasiten

- Bruk kildene appen bruker i repoet: de committede snapshotene og databasegrunnlaget i
  [`grunnlag/`](grunnlag/) (se under), ikke databaseverdier som ikke er eksportert. Oppgi
  fil, kode/rad og hentedato i `sources` eller i verdiens `source`.
- Følg de avgjorte reglene: 1 ts = 5 ml og 1 ss = 15 ml; tetthet fra dl-mål, ellers FAO-alias,
  ellers skjemål (ADR 0126); stk bruker hel-vare-vekt, delenheter som fedd egen vekt (ADR 0099/0123);
  datalån (ADR 0130); stk uten kildebelagt vekt gir ingen masse (ADR 0029).
- Næring per porsjon: sum over linjene av gram ÷ 100 × verdi per 100 g, delt på porsjoner. Linjer
  uten masse eller uten verdi bidrar ikke; da er tallet en delsum (`completeness`).
- Pris: mengdene er spiselig vekt. Selges varen hel, er kr = gram ÷ spiselig andel × kr per kg, med
  Matvaretabellens «Spiselig del». Hver spennvare vurderes for seg, og en renset vare rettes ikke (#645).
- Lever fasiten i en PR. Feiler testen fordi appen regner feil, opprett et Issue til Dev
  (`ansvar:dev`) og merk verdien med `knownDeviation` som peker på saken. Var fasiten feil, rett fila
  og forklar i `notes`.
- Fasiten gjelder kildeversjonene som står i hver fil. Når en kilde, en mapping eller en pris byttes,
  regnes den berørte linjen ut på nytt for hånd fra kilden, og JSON-en (og eventuell md-fil)
  oppdateres i samme PR. Fasiten skal aldri oppdateres ved å kopiere appens resultat.

## Slik er fasiten laget

1. Ingredienslinjene er hentet fra den publiserte oppskriften (agent-API-et `get_recipe`, som
   viser den slik leseren får den, med redaktørendringer). Testen krever at linjene fortsatt er de samme
   som på nettstedet (#649).
2. Hver mengde er regnet om til gram med Matvaretabellens porsjonsmål (tetthet fra «1 dl = X g»,
   ellers skjemål; standardvekt fra «stk»/«fedd») og de vedtatte reglene: valgfrie linjer med mengde
   telles (ADR 0171), datalån (ADR 0130), klima «ikke aktuelt» for salt, vann og tørket krydder
   (regel a76136bb).
3. Næring, klima og pris er lest direkte fra kildefilene (Matvaretabellen-snapshot, Poore & Nemecek
   S2-regnearket, AGRIBALYSE 3.2-regnearket, Kassalapp-snapshot og prisrader), ikke fra appens
   kode eller resultat. Bidrag = gram × verdi per gram; per porsjon = sum ÷ porsjoner.
4. Først etterpå er appens resultat regnet med appens egen kode og sammenlignet.

## Funn

Næring og masse stemmer på alle tre oppskriftene. Avvikene som gjaldt Dev er rettet
([ADR 20261214-0rc7](../../adr/20261214-0rc7-dekning-for-klima-og-pris-per-porsjon.md), #628 og #635),
og alle linjer har pris (#623), sist fornyet 26.12.2026 (#702). Ingen
`knownDeviation` står igjen. #649 er også rettet: testen krever de samme linjene som på nettstedet.

| Avvik | Oppskrift | Rettet slik | Sak |
|---|---|---|---|
| Klima merket «minstemål» selv når bare «ikke aktuelt»-linjer manglet | Gresk salat | Salt, vann og tørket krydder teller som dekket (bidrag 0) | [#620](https://github.com/peohol/etisk-mat/issues/620) |
| Pris vist som beløp når 90 % av massen manglet pris | Tzatziki | Kr per porsjon vises først når minst 90 % av massen har pris; ellers «Mangler pris for …» | [#621](https://github.com/peohol/etisk-mat/issues/621) |
| Balsamico brukte eplecidereddik som klimaproxy | Gresk salat | AGRIBALYSE «Vinaigre balsamique» (11091) og «Vinaigre» (11018) for vineddik | [#622](https://github.com/peohol/etisk-mat/issues/622) |
| Manglende og lite representative priser | Alle | Vanlig balsamico, feta og egen rødløkpris lagt inn 14.12.2026; yoghurt, agurk og egg lagt inn 26.12.2026. Alle linjenes priser er fornyet med prisdato og merket hel eller renset samme dag ([#702](https://github.com/peohol/etisk-mat/issues/702)) | [#623](https://github.com/peohol/etisk-mat/issues/623) |
| Eldre redaktørpriser skjuler prishull; testen ser ikke DB-prisene | Alle | Hull-oversikt, ingredientside og agent-API teller bare DB-bevis skåringen bruker; testen regner med eksporterte prisrader | [#628](https://github.com/peohol/etisk-mat/issues/628) |
| Testen så ikke klimabevisene i databasen; dill sto som «mangler» | Tzatziki | Testen regner med eksporterte klimabevis; klima er fullstendig | [#635](https://github.com/peohol/etisk-mat/issues/635) |
| Testen så ikke næring, vekt og «ikke aktuelt» fra databasen, og «ikke aktuelt» blåste opp energien | Kyllinggryten | Testen regner med eksportert ingrediensgrunnlag, og «ikke aktuelt» teller som dekket med bidrag 0 | [#884](https://github.com/peohol/etisk-mat/issues/884) |
| Fasit og test så ikke redaktørendringer (`recipe_overrides`) | Speilegg, gresk salat | Speilegg er regnet på nytt med ¼ ts pepper og ¼ ts havsalt. Salaten står med rødløk, som i kilden; den utdaterte endringen til løk er rettet i databasen. `get_recipe` viser redaktørendringene, og testen feiler når linjene avviker | [#649](https://github.com/peohol/etisk-mat/issues/649) |

`completeness.environment` gjelder klimatallet (kg CO2e), som er miljøtallet fasiten regner ut.
Arealbruk kan være en delsum når en kilde mangler den (AGRIBALYSE har ikke arealbruk); appen merker
da raden med †, ikke klimatallet.

## Grunnlag fra databasen

Live-appen legger data fra databasen foran de committede filene (ADR 0177/0185). Testen gjør det
samme med committede eksporter, så den regner som live-appen (#628, #635, #884):

| Fil | Innhold | Oppdater |
|---|---|---|
| [`grunnlag/prisrader.json`](grunnlag/prisrader.json) | gjeldende prisrader (`ingredient_price_snapshots`) | `pnpm fasit:prisgrunnlag` |
| [`grunnlag/klimabevis.json`](grunnlag/klimabevis.json) | klimabevisene skåringen bruker (`ingredient_admin_evidence`) | `pnpm fasit:klimagrunnlag` |
| [`grunnlag/ingredienser.json`](grunnlag/ingredienser.json) | datalån, Matvaretabellen-rader (næring og vekt), godkjente «ikke aktuelt» og slettede ingredienser (`ingredient_data_borrows`, `ingredient_nutrition_snapshots`, `ingredient_gap_not_applicable`, `ingredient_admin_state`) | `pnpm fasit:ingrediensgrunnlag` |
| [`grunnlag/oppskrifter.json`](grunnlag/oppskrifter.json) | de publiserte oppskriftene med fasit, med redaktørendringer lagt på | `pnpm fasit:oppskriftsgrunnlag` |
| [`grunnlag/dyrevelferd.json`](grunnlag/dyrevelferd.json) | kildedyrene dyrevelferden regnes med (`ingredient_welfare_sources`). Brukes ikke av fasittesten, men av simuleringen av [«Mest for pengene»](../value-for-money-1.0.0.md) | `pnpm fasit:velferdsgrunnlag` |

- Gamle butikkpriser justeres til dagen prisgrunnlaget ble eksportert (`exportedAt`), så en ny måned i SSBs
  prisindeks ikke endrer fasiten ([ADR 20261226-8ene](../../adr/20261226-8ene-gamle-butikkpriser-justeres-med-ssbs-prisindeks.md)).
- Kommandoene leser databasen (krever `SUPABASE_URL` og `SUPABASE_SERVICE_ROLE_KEY` i miljøet) og
  skriver fila bare når innholdet er endret.
- `pnpm fasit:sjekk` sier om alle fem fortsatt er gjeldende. Testen i CI ser bare de committede filene, så
  kjør sjekken før du leverer en fasit, og når en oppskrift, en pris, et klimatall eller et
  datahull er endret.
- Er en oppskrift endret på nettstedet: kjør `pnpm fasit:oppskriftsgrunnlag`. Testen feiler da og viser
  hvilke linjer som avviker. Regn dem ut på nytt for hånd i samme PR. Notat, form, tilstand,
  seksjon, pynt, standardporsjon, kildens ordlyd og merker fra kontrollen sammenlignes ikke. Kildens ordlyd kan likevel
  avgjøre vekten, så testen krever også at nettstedets egne linjer gir fasitens tall (#924).
- Med `-- --sjekk` (f.eks. `pnpm fasit:klimagrunnlag -- --sjekk`) sier de bare om eksporten fortsatt er
  gjeldende, og hvilke ingredienser som er nye, endret eller fjernet.
- Når en pris eller et klimatall en fasit bruker er byttet i databasen: kjør eksporten, regn linjen ut på
  nytt for hånd fra kilden og oppdater fasiten i samme PR. Prisradene er uforanderlige, så rad-id-en i
  verdiens `source` viser hvilken versjon fasiten bygger på. Klimabevis kan få nytt tall under samme id;
  sjekken sammenligner derfor innholdet.
- En linje med godkjent «ikke aktuelt» bidrar 0 og gjør ikke summen til en delsum. Den skaleres heller ikke
  opp i energien (ADR 20261214-0rc7, punkt 10).
