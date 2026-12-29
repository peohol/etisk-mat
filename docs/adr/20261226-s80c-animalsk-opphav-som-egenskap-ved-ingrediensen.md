# ADR 20261226-s80c: Animalsk opphav som egenskap ved ingrediensen

- Status: Akseptert. Hva en rett gjør når velferdsdata mangler, er endret i ADR 20261226-vn22
- Dato: 2026-12-26
- Bygger på: ADR 0034 (dyrevelferd), ADR 0054 (garnityr uten mengde), ADR 0074 (ærlige hull),
  ADR 0190 (publiseringsklar), ADR 20261226-ggqg (én ingrediens-id og kategori)

## Kontekst

Om en rett er vegansk, og om dyrevelferd gjelder, ble lest av kategorien alene: kjøtt, fisk, egg og meieri.
Honning er en tørrvare og majones er en saus, så coleslaw og timatim fitfit ble «Vegansk» med dyrevelferd
100 ([#714](https://github.com/peohol/etisk-mat/issues/714)). Vi manglet også et svar for varer der
innholdet varierer: 34 av 123 loffvarer med ingrediensliste har melk eller egg.

## Beslutning

1. **Én regel, `animalOriginOf` i domenepakken,** gir hver ingrediens ett opphav. Kostmerkene, dyrevelferden,
   etikken og velferdshullene bruker den samme regelen.

   | Opphav | Eksempel | Kostmerke | Dyrevelferd |
   | --- | --- | --- | --- |
   | `none` | tomat, tørr pasta | vegansk | gjelder ikke |
   | `varies` | loff | vegetarisk, «Vegansk hvis loff er uten melk og egg» | regnes uten animalsk bidrag, og det sies |
   | `uncertain` | pesto, krydderblanding | bare forbeholdet, ikke noe merke | «Ikke vurdert» |
   | `vegetarian` | egg, ost, honning, majones | vegetarisk | krever velferdsdata |
   | `non_vegetarian` | kjøtt, fisk, gelatin | ikke noe merke | krever velferdsdata |

2. **Rekkefølgen er** animalsk kategori, så en eksplisitt vurdering (`animalOrigin` eller `diet`), så
   allergener, så navnet. En ny ingrediens klassifiseres dermed med en gang, uten en liste over enkeltvarer.
   Et nytt visningsnavn kan ikke gjøre opphavet mildere.
3. **Mangler velferdsdata, er det et synlig hull,** også for honning og majones (Kunnskaps avgjørelse i #714).
   «Ikke aktuelt» er feil for en animalsk vare. Majones arver ikke velferden til egg, fordi nesten alle
   kaloriene kommer fra oljen. Kildedyr kan fortsatt bare settes i de animalske kategoriene.
4. **Skåringsformlene er uendret** og beholder versjonen. Det er klassifiseringen av ingrediensene som er rettet.

5. **Allergener bruker de samme navnereglene** ([#722](https://github.com/peohol/etisk-mat/issues/722)). En
   rett har sikre allergener, varer der innholdet varierer mellom merker (loff: melk, soya, egg og sesam) og
   varer med ukjent innhold. De to siste vises som egne setninger, ikke som «kan inneholde», som på matvarer
   betyr spor. Filteret skjuler en rett når vi ikke kan utelukke et allergen brukeren unngår, og en rett med
   ukjent innhold er ikke trygg for noe allergen. En eksplisitt allergenvurdering på ingrediensen er fasit.
   Allergenene følger det Kunnskap fant i varene bak prisene og i vanlige merker (#722): sulfitt i balsamico,
   vineddik og dijonsennep er sikkert, mens sennep i majones varierer. Saft på flaske kan ha sulfitt, men ikke
   når oppskriften ber om nypresset. En vare som er kjent på navnet, får ikke noe forbehold, så allergenene
   må legges inn samtidig med navnet. Er de usikre, er varen ukjent (vegansk burger). «Chilisaus» er delt i sterk og søt: den sterke varierer, den
   søte har ingen, og et navn uten type er ukjent.
   Kjøpte krydderblandinger («tacokrydder») har ukjente allergener, men regnes som plantebaserte.

6. **Et navn regelen ikke kjenner, er ukjent** i «sauser og smakstilsetninger» og «annet», der sammensatte
   varer havner. Andre kategorier sier selv at varen er en plante. En ukjent vare blir kjent når den får riktig
   kategori, når `animalOrigin` settes, eller når ordet legges til i `ingredientNameRules.ts`.
7. **En animalsk ingrediens uten mengde gir «Ikke vurdert» dyrevelferd,** også når den er valgfri. Unntaket er
   pynt, stekefett og smakssetting, som kjennes på merkingen som garnityr eller notatet («til dryssing»,
   «etter smak»). Egg uten mengde i stekt ris ga før dyrevelferd 100.

8. **Ost med animalsk løpe gir forbehold på kostmerket** (tillegg 28.12.2026,
   [#880](https://github.com/peohol/etisk-mat/issues/880)). Løpe fra kalve- eller lammemage er et produkt av et
   slaktet dyr, som gelatin i pkt. 1. Retter med parmesan, Grana Padano, Gorgonzola eller Pecorino Romano får
   derfor «Vegetarisk hvis parmesan er uten animalsk løpe» i stedet for «Vegetarisk», og kommer ikke med i søk etter
   vegetariske retter. Opphavet er fortsatt `vegetarian`, så dyrevelferd og etikk er uendret. Lista har bare oster der
   produktforskriften krever slik løpe:
   [Parmigiano Reggiano](https://backend.parmigianoreggiano.com/uploads/disciplinare_PR_EN_clean_02072025_55f8b10686.pdf)
   (art. 3), [Grana Padano](https://eur-lex.europa.eu/eli/reg_impl/2011/584/oj/eng),
   [Pecorino Romano](https://eur-lex.europa.eu/eli/C/2026/4125/oj) og
   [Gorgonzola](https://www.gob.mx/cms/uploads/attachment/file/245701/IT_Gorgonzola.pdf). For andre oster varierer løpen mellom
   produsentene, og de får ikke noe forbehold uten at det er undersøkt. Forskriftene for de tre siste er bare lest som
   utdrag i søk, fordi sidene er sperret i miljøet agentene kjører i.

## Konsekvenser

- I dagens katalog endres opphavet for honning, majones, loff og krydder til stekt ris. Coleslaw og timatim
  fitfit blir vegetariske uten skår for dyrevelferd og etikk. Bruschetta og gazpacho beholder tallene, men
  blir «Vegetarisk» med forbehold.
- Navneregelen kan ta feil av en ny vare. I de åpne kategoriene blir feilen et forbehold for mye, ikke et
  «Vegansk» uten grunn. En sammensatt vare som legges i en ren plantekategori, kan fortsatt bli feil. Regelen er prøvd mot alle varenavn i Matvaretabellen,
  og en feil rettes i navneregelen eller med `animalOrigin` på ingrediensen. En test lister varene i den
  innebygde katalogen som ikke er rene planteråvarer.
- Et velferdshull for honning eller majones kan ikke fylles med dagens kilder. Etter ADR 0190 kan slike retter
  ikke gjøres synlige før repo-eier har avgjort om «Ikke vurdert» er godt nok da.
- Tillegg 28.12.2026: vanlige fiskeslag uten «fisk» i navnet (lysing, kveite, uer) gir allergenet fisk, og en
  vare i kategorien fisk og skalldyr som navnet ikke kjennes igjen på, får «ukjent innhold». Sjekkliste er
  Matvaretabellens fiskegrupper. Challah gir egg og er dermed vegetarisk, ikke vegansk.
