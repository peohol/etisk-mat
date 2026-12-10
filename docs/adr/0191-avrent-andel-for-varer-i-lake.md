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

1. **Kilde.** Codex Alimentarius sin standard for bordoliven (CXS 66-1981, rev. 2013, tabell 5) setter
   minste avrente vekt til 50 % for hele oliven og 40 % for oliven uten stein, fylte og i skiver. Tallene
   står i `DRAINED_FRACTION_TABLES` (packages/public-data), versjonert i git, aldri i regelen.
2. **Andelen gjelder pakningens vekt.** Standarden regner andelen av beholderens vannkapasitet; for glass
   og bokser med lake er det omtrent nettovekten. Siden det er en minsteverdi, blir prisen per kilo et
   øvre anslag, aldri for lav.
3. **Bare med regel.** Andelen brukes bare når varen ligger i lake, ingen avrent vekt er oppgitt, og en
   avgjort regel gir `grants: ["drained_fraction"]` for ingrediensen. Oppgitt avrent vekt går alltid
   foran. Varer i liter regnes ikke om.
4. **Sporbarhet.** Pakningskilden lagres som `drained_estimated`, og begrunnelsen får en fast merknad med
   kilden. Kontrollen kjenner igjen fyllingen med og uten merknaden.
5. **Utvidbart.** Andre varer i lake (kapers, sylteagurk) får en egen tabell med egen kilde når det trengs.

## Konsekvenser

- Oliven kan prises uten at noen gjetter vekten, og prisen er heller for høy enn for lav.
- CHECK-en på `weight_source` legges til med `not valid`, og en test holder den lik domeneskjemaet.
