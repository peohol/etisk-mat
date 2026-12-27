# Kildevurdering og beslutning: Mattilsynet og EFSA – holdbarhet

> **Beslutningsprotokoll.** Repo-eier har godkjent Mattilsynet for holdbarhet, og EFSA **bare for mat etter
> åpning**. De er ikke lagt i kilderegisteret ennå, fordi registeret mangler en dimensjon for holdbarhet. Den lages i etappe 4 av
> [måltidsplanleggingen](../../plans/maltidsplanlegging-og-bruker-mcp.md). Til da kan ingen data bruke dem.

## Beslutning (protokoll)

- **Dato:** 2026-12-27
- **Beslutningstaker:** repo-eier. «Jeg er enig i punktene», som svar på disse to:
  - «Bruk Mattilsynet som kilde for holdbarhet.»
  - «Bruk EU-organet EFSA som kilde for mat etter åpning, når vilkårene for bruk er vurdert.»
- **Faglig bruk:** [Holdbarhet og oppbevaring](../../product/holdbarhet-og-oppbevaring.md) (kilde M1–M5 og E1).

## Mattilsynet

- **Hva vi bruker:** råd til forbrukere om oppbevaring, rester, frysing, tining og datomerking.
- **Vilkår**, lest i original 2026-12-27
  ([Vil du bruke tekstar frå Mattilsynet?](https://www.mattilsynet.no/om-mattilsynet/vil-du-bruke-innhold-fra-mattilsynet)):
  Mattilsynet har opphavsretten. Tekstene kan brukes når kilden oppgis, og ikke der de kan misforstås eller villede.
  Siden nevner ikke NLOD, så lisensen for åpne data gjelder ikke uten videre her.
- **Krav til bruk:**
  - Skriv med egne ord, og vis «Kilde: Mattilsynet», nettadressen og datoen vi leste siden.
  - Vis forbeholdene sammen med tallet. «2–4 dager» uten vilkårene om kjøling kan villede.
  - Skill rådet fra vår egen tolkning.
- **Pålitelighet:** høy, norsk myndighet. **Gjelder:** Norge.

## EFSA

- **Hva vi bruker:** bare [Guidance on date marking, part 2](https://doi.org/10.2903/j.efsa.2021.6510) (2021), om
  mat etter åpning. Det dokumentet sier om ny frysing, er bare faglig bakgrunn og ikke del av godkjenningen. Andre
  EFSA-dokumenter vurderes for seg.
- **Vilkår**, lest i selve dokumentet: Creative Commons Navngivelse-IngenBearbeidelse (CC BY-ND). Fri bruk og
  spredning når verket siteres riktig og ikke endres eller bearbeides.
- **Vurdering:** Vi kan bruke faglige funn, skrevet med egne ord og med kilde. Lisensen verner teksten, ikke
  opplysningene i den. Dette er vår vurdering, ikke juridisk rådgivning.
- **Krav til bruk:**
  - Ikke publiser oversatt eller omarbeidet tekst, tabell eller beslutningstre fra dokumentet.
  - Oppgi EFSA, tittel, år og DOI. Skriv aldri at EFSA har godkjent appen eller anslagene.
- **Pålitelighet:** høy. **Gjelder:** EU/EØS. Dokumentet er skrevet for produsenter og gir ikke dager per vare. At vi
  bruker det for en vare hjemme, er vår tolkning.

## Avgrensning

- Gjelder ikke næring, miljø, dyrevelferd, pris eller oppskrifter. Den eldre godkjenningen av Mattilsynet for
  [dyrevelferd](mattilsynet.md) er uendret.
- Matvett og USDA FoodKeeper er ikke godkjent.
- Bare manuell henting.
- **Neste vurdering:** når etappe 4 starter, eller når en av sidene endres.

## Til Dev i etappe 4

1. Lag en egen dimensjon for holdbarhet i `SourceDimension`, slik `density` ble lagt til.
2. Før opp **to nye kilder** bare for denne dimensjonen, og noter at EFSA bare gjelder mat etter
   åpning. Ikke utvid `src-mattilsynet-opendata`: den har andre vilkår
   og et annet formål.
