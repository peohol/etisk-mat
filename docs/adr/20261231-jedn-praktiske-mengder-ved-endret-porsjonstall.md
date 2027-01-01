# ADR 20261231-jedn: Praktiske mengder ved endret porsjonstall

- Status: Akseptert (repo-eiers bestilling 31.12.2026)
- Dato: 2026-12-31
- Bygger på: ADR 0006 og 0029 (`stk`), 0101 (deterministiske tall), 20261229-st09 (ingredienslinjer)

## Kontekst

Mengdene ble ganget rett med porsjonstallet, så en rett til fire laget til ti viste «2,6 aubergine», «5,2 fedd» og
«1035 g tomater». Ingen lager mat slik. Repo-eier bestilte at en skalert oppskrift skal se ut som om en erfaren kokk
har skrevet den for det valgte antallet, uten at retten endrer karakter.

## Beslutning

1. **Tre mengder.** Den teoretiske er oppskriftens egen ganget med skalaen, og regnes alltid på nytt fra originalen.
   Den praktiske er det kokken måler opp, og er grunnlaget for ingredienslista, stegene, enhetsbyttet, næring, miljø og
   pris per porsjon. Innkjøpsmengden er hele pakninger og stykker, og regnes etter at rettene er summert.
2. **Én ren funksjon**, `practicalQuantities` i `packages/domain/src/practicalQuantity/`, brukes av alle flater.
   Ingen språkmodell, ingen lagrede avrundinger. Samme oppskrift, skala, regler og kontekst gir alltid samme svar.
3. **Harde grenser først, så laveste kostnad.** En mengde utenfor ingrediensens toleranse forkastes, uansett hvor rund
   den er. Blant de andre velges den med lavest samlet kostnad for avvik, tungvint mål og rest.
4. **Hele retten vurderes til slutt**, etter vekt, energi og væske. Målet er innenfor 8 %. Over 12 % velges heller et
   tungvint mål. I bakst holdes forholdet mellom ingrediensene.
5. **Kunnskap eier egenskapene** (toleranse, deling, pakninger, unntak) som data i `data/quantities/`. Dev eier motoren
   og tallene som veier hensynene mot hverandre. Uten klassifisering gjelder en forsiktig standard per kategori.
6. **Mengder i fritekst regnes ut ved visning.** Kildeteksten beholdes. Hvert tall i notater og steg følger porsjonene,
   følger en ingredienslinje eller står fast. Et tall ingen regel kjenner, stopper testen over alle oppskriftene.

Reglene og tallene er forklart i [praktiske mengder](../product/praktiske-mengder.md).

## Vurdert og valgt bort

- **Avrunding linje for linje uten helhet:** «alt opp til nærmeste hele» gir 15 % mer mat i en rett med mange grønnsaker.
- **Ferdige tabeller over pene tall:** må vedlikeholdes og dekker aldri alle størrelser. Kandidatene regnes ut.
- **Lagre avrundede mengder i oppskriften:** avrundingen ville hope seg opp når porsjonstallet endres flere ganger.
- **Fast eller dempet skalering** (salt som øker mindre enn maten): kan legges til i den teoretiske mengden senere.
  Den flytter næringstall per porsjon og trenger eget faglig grunnlag.

## Konsekvenser

- Næring, miljø og pris per porsjon endrer seg litt med porsjonstallet, fordi de følger det som faktisk lages.
  Skåringsmetoden er uendret. Ved oppskriftens eget porsjonstall vises kildens mengder. Omregnede kopper og pund
  (237 ml) gjøres praktiske også der. Unntak fra 1.1.2027 (#1064): grønnsaker og frukt i volum vises i antall ved alle
  porsjonstall, så målet ikke skifter mellom dem. Ved oppskriftens eget er det bare visningen som endres, ikke mengden
  næring, skår og pris regnes av. Er antallet mer enn 20 % unna volumet, vises volumet (#1099). Grensen er skjønn.
- Nye ingredienser virker uten klassifisering, men med trangere valg. Rapporten viser hvilke det gjelder.
- `pnpm mengder:rapport` viser alle publiserte oppskrifter ved åtte porsjonstall, og kjøres når regler eller vekter endres.
