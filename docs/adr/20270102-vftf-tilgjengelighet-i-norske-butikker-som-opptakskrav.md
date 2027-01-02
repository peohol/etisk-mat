# ADR 20270102-vftf: Tilgjengelighet i norske butikker som opptakskrav

- Status: Akseptert (bestilt av repo-eier 2.1.2027, «godkjent for implementering»)
- Dato: 2027-01-02
- Bygger på: ADR 0089 (tilgjengelighet er ikke en skår), ADR 0101 (tall kontrolleres mot kilden), ADR 0157 (hva som er i
  katalogen), ADR 0187 (agenter foreslår å forkaste)

## Kontekst

En osteomelett ba om Monterey Jack og Pepper Jack. Begge var koblet til «Gulost», så pris og tilgjengelighet så vanlige ut,
selv om ingen norsk butikk i Kassalapp har dem. Det ble oppdaget etter at næring, miljø, pris, steg og porsjoner var laget.

## Beslutning

1. **Tilgjengelighet er et krav for å komme inn, ikke en skår.** Det linjen faktisk ber om, skal kunne kjøpes i vanlige norske
   dagligvarebutikker. Klassene og kriteriene står i [#1147](https://github.com/peohol/etisk-mat/issues/1147). Ukjent
   er ikke det samme som utilgjengelig.
2. **En ferdig oppskrift tas ut med `pnpm pipeline withdraw`**, i en PR med begrunnelse. Kandidaten blir `rejected`,
   oppskriften går av katalogen, og fila, skårene og historikken blir liggende. Nettstedet og agentene ser den ikke fra neste
   utrulling (`withdrawnRecipes` i referansefila), uten migrasjon. Planer, favoritter og vurderinger som peker på den, røres
   ikke. Bare en ny PR kan ta den inn igjen; «Vis igjen» i admin gjelder ikke.
3. **Det som er forkastet, kommer ikke inn igjen.** Den samme siden stoppes av adressen, som før. Den samme oppskriften fra en
   annen side eller med et annet navn stoppes rett etter uthentingen, når minst 80 % av ordene og tallene i
   ingredienslinjene er felles. Det gjelder bare når det var innholdet som ble forkastet. En ny
   rett kan heller ikke få id-en eller adressen til en annen, for da ville den blitt skjult sammen med den.
4. **En bedre oppskrift på den samme retten slipper inn.** Det som er tatt ut, er ikke med i duplikatkontrollen. Den nye må ha en
   egen id og adresse, så den gamle ikke overskrives. Er den gamle fortsatt synlig, sier den nye med `replaces` hvilken
   oppskrift den erstatter. Da ser duplikatkontrollen bort fra akkurat den, og nettstedet bytter dem når den nye blir synlig.
5. **En tilpasning er selve oppskriften, ikke et råd ved siden av.** Et avvik fra kilden skrives i en egen fil
   (`data/pipeline/adaptations/`, [runbook](../runbooks/tilpasninger.md)) med kildens linje ordrett, den nye linjen og grunnen,
   og gjennomgås i en PR. Koden bytter linjen i uthentingen og i oppskriften, så næring, miljø, dyrevelferd, pris, allergener,
   kosthold, handleliste og steg regnes av det leseren faktisk skal kjøpe. Kildens egen uthenting tas vare på. Tall i den
   tilpassede retten må stå i kilden eller i tilpasningen. Leseren ser hva som er endret og hvorfor, nederst på
   oppskriftssiden.
6. **Den samme fila virker før og etter innhentingen.** Ligger den der når siden leses inn, tilpasses oppskriften fra første steg.
   En ferdig oppskrift tilpasses ved neste bestilte kjøring og går gjennom skåring og kontroll på nytt. Passer tilpasningen ikke
   med kilden, endres ingenting. Adressen og id-en beholdes når en ferdig rett får nytt navn.
7. **Råd om trygg mat kan ikke forsvinne stille.** Nye steg som mangler håndvask, steketermometer eller gjennomsteking som dagens
   steg har, stoppes, både i tilpasninger og stegutkast. En tilpasning kan si hvorfor rådet ikke trengs.

## Konsekvenser

- Den manuelle seeden sletter ikke raden til en oppskrift som er tatt ut (tillegg til ADR 0157).
- Adressen til en oppskrift som er tatt ut, kan ikke brukes om igjen.
