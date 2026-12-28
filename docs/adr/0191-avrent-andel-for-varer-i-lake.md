# ADR 0191: Kildebelagt andel avrent vekt for varer i lake

- Status: Akseptert
- Dato: 2026-12-10
- Bygger på: ADR 0179 (pris i DB), ADR 0182/0184 (regler med tillatelser), ADR 0190 (publiseringsklar)

## Kontekst

Oppskrifter måler oliven uten lake, men butikkene oppgir nesten alltid vekten med lake. Prisen per kilo
ville da bli omtrent halvparten av den riktige, så koden avviser slike varer (`drained_weight_unknown`).
Ingen olivenvare i Kassalapp oppgir avrent vekt. Repo-eier avgjorde regelen 11c5fc94 med «Fast avrent
andel»: systemet regner om med en kildebelagt andel.

## Beslutning

1. **Kilde.** Repo-eier valgte USDA-standarden for hermetiske oliven (*United States Standards for
   Grades of Canned Ripe Olives*, § 52.3755). Minste avrente vekt i boks 300 × 407 (small–large) er
   219,7 g for hele oliven og 170,1 g uten stein, mot en vannkapasitet på 430,9 g. Det gir andelene
   0,510 (hele) og 0,395 (uten stein, fylte og i skiver). Tallene står i `DRAINED_FRACTION_TABLES`
   (packages/public-data), versjonert i git, og andelen regnes ut der. Kilden er
   `src-usda-canned-ripe-olives` i kilderegisteret, med vurdering i
   docs/source-policy/reviews/usda-canned-ripe-olives.md.
2. **Andelen gjelder pakningens vekt.** Standarden regner andelen av boksens vannkapasitet; for glass
   og bokser med lake er det omtrent nettovekten. Siden det er en minsteverdi, blir prisen per kilo et
   øvre anslag, aldri for lav.
3. **Bare med regel.** Andelen brukes bare når varen ligger i lake, ingen avrent vekt er oppgitt, og en
   avgjort regel gir `grants: ["drained_fraction"]` for ingrediensen. Oppgitt avrent vekt går alltid
   foran. Varer i liter regnes ikke om.
4. **Sporbarhet.** Pakningskilden lagres som `drained_estimated`, og begrunnelsen får en fast merknad med
   kilden. Kontrollen kjenner igjen fyllingen med og uten merknaden.
5. **Utvidbart.** Andre varer i lake (kapers, sylteagurk) får en egen tabell med egen kilde når det trengs.

## Tillegg 26.12.2026: samme strekkode, ulik vekt ([#807](https://github.com/peohol/etisk-mat/issues/807))

Butikkene oppgir ofte ulik vekt for samme vare i lake: Tines ferske mozzarella står med 225 g i tre butikker
og 130 g hos Oda. Prisen per kilo ble da opptil 45 % for lav.

6. **Oppgitt avrent vekt gjelder strekkoden.** Oppgir én av radene i Kassalapp avrent vekt, brukes den for
   alle butikkene. «(125g) 225g Inklusive Lake» regnes som oppgitt: Navnet har nøyaktig to vekter og sier at
   den ene har med laken, så den minste er varen. Ingen rad regnes av nettovekten når en annen oppgir
   avrent vekt. Er de oppgitte avrente vektene litt uenige, beholder radene sin egen, og de andre avvises
   (`drained_weight_unknown`). Er de klart uenige (pkt. 7), avvises hele strekkoden.
7. **Klar uenighet uten avrent vekt avvises** (`package_size_disputed`). Grensen er en faktor på 1,2 mellom
   butikker med fersk pris. I et utvalg på 1472 strekkoder 26.12.2026 hadde 521 mer enn én oppgitt størrelse.
   Av dem var 25 over grensen, de fleste varer i lake eller olje. Gamle rader og rader uten pris teller ikke
   med, for de kan gjelde en annen pakning. Regelen går foran den anslåtte
   andelen i pkt. 1–3, og anslår aldri hvilken vekt som er riktig.
8. **`price_candidates` viser begge vektene** når butikkene er uenige. De fem mest aktuelle varene slås opp
   på strekkoden, de uenige først, og regnes av de samme radene som når prisen lagres (`storesComplete`). Søket
   gir nemlig bare rader som passer søkeordet og har pris, og den avrente vekten står ofte på en annen rad
   ([#810](https://github.com/peohol/etisk-mat/issues/810)).

Oppgir alle butikkene samme vekt med lake, og ingen rad sier hva varen veier uten, kan ikke koden se det.
Agenten må da velge en vare med kjent avrent vekt.

## Tillegg 28.12.2026: andelen produsenten oppgir

Oppgir ingredienslisten hvor stor del av pakningen som er selve varen, går den andelen foran standardens. Hermetikk
der navnet ikke nevner laken, kjennes igjen på ingredienslisten. Se
[ADR 20261228-zez8](20261228-zez8-pakningsvekten-er-den-maten-oppskriften-bruker.md).

## Konsekvenser

- Oliven kan prises uten at noen gjetter vekten, og prisen er heller for høy enn for lav.
- CHECK-en på `weight_source` legges til med `not valid`, og en test holder den lik domeneskjemaet.
