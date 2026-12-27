# Forslag 09: Ernæring over tid, og hvordan skårene brukes sammen

> **Status: forslag, ikke vedtatt.** Faggrunnlag for etappe 5 og 6 i
> [planen for måltidsplanlegging](../../plans/maltidsplanlegging-og-bruker-mcp.md), del C av
> [#836](https://github.com/peohol/etisk-mat/issues/836). Ingen formel, vekt eller data endres. Regneeksempler:
> [fasit for ernæring over tid](../fasit/ernaering-over-tid/README.md) («eks.» under).

## Kort sagt

1. Appen viser **hvor mye maten bidrar med** av hvert næringsstoff. Den sier bare noe om hele kostholdet når brukeren har
   bekreftet at alt er med i minst sju dager.
2. **Dekning, kostholdskvalitet, variasjon og helseskår er fire forskjellige ting** og vises hver for seg. Ingen samlet ernæringsskår.
3. **Hvert mål teller én gang** når menyer sammenlignes. Etikk brukes ikke sammen med helse, miljø eller dyrevelferd.
4. **Et manglende tall er ukjent**, aldri null. Det avgjør hvilke setninger appen kan bruke.

## Hva som er dokumentert, og hva som er valg

| Påstand | Grunnlag | Sikkerhet |
|---|---|---|
| Referanseverdiene er oppgitt per dag, men gjelder snittet over minst en uke | Helsedirektoratet [1] | Høy, men lest i søkeutdrag (se «Hull») |
| Anbefalte mengder fordelt på alder, kjønn, graviditet og amming | Matvaretabellens API [2], hentet 27.12.2026 | Høy. Stikkprøver for 4–6 år og voksne 25–50 år stemmer med Helsedirektoratets tabell [3] |
| Kostdata alene viser bare hvor sannsynlig det er at én person får nok. Et inntak under et «tilstrekkelig inntak» (AI) gir ingen konklusjon | Institute of Medicine [4] | Høy. Amerikansk metode, samme begreper |
| Én uke er for kort til å kjenne en persons vanlige inntak av alle stoffer. I en studie av 29 voksne trengtes i snitt 31 dager for energi og 433 for vitamin A | Basiotis m.fl. 1987 [5] | Middels. Liten og gammel studie |
| En samlet kvalitetsskår bør regnes av samlet inntak, ikke som snitt av skårer | Freedman m.fl. 2008 [6], og prinsipp 8 i AGENTS.md | Høy for grupper |
| Variasjon henger sammen med næringsdekning, men er ikke det samme (korrelasjon rundt 0,5) | Studier fra Manila og Sri Lanka [7] | Middels. Andre kosthold enn det norske |
| Koking endrer innholdet. Brokkoli har 105 µg folat per 100 g rå og 47 µg kokt | Matvaretabellen 06.747 og 06.725 [2] | Middels. Trolig ulike prøver |
| Norske voksne har lavt eller lavere enn anbefalt inntak av bl.a. folat, selen og vitamin D uten tilskudd, og kvinner av jern, kalsium og jod | Norkost 4 [8] | Middels. Lest i søkeutdrag, og rapportene er ikke helt like |

Resten av dokumentet er vår faglige anbefaling. Valgene Peder må ta, står samlet nederst.

## Metode for dekning over tid

### 1. Avgjør først hva planen omfatter

| Omfang | Når | Det appen kan si |
|---|---|---|
| `selected_meals` | Bare noen måltider er planlagt, for eksempel middager | «Middagene gir omtrent 10 % av jernet som anbefales for uka.» Ingen vurdering av nok eller for lite |
| `with_fixed_meals` | Planen og kjente faste måltider er lagt inn | Det samme, og hvilke måltider som mangler |
| `complete_diet` | Brukeren har bekreftet at all mat, drikke og tilskudd er med, i minst sju sammenhengende dager | Planens snitt per dag mot anbefalt nivå |

Appen skal aldri gjette omfanget. Sju middager er fortsatt `selected_meals`. Ikke bruk en antatt andel av dagen som «middagens
del» og døm middagen mot den.

### 2. Regn per person og spist porsjon

- Bidrag = gram spist ÷ 100 × innhold per 100 g, summert fra ingrediensene.
- Porsjoner registreres per person og dag. En rest teller dagen den spises. Mat som kastes eller fryses, teller ikke (eks. 3).
- Ukjent fordeling i husstanden gir tall per porsjon, ikke per person.
- Planlagt og faktisk spist holdes i hvert sitt felt. «Planen gir», ikke «du har fått i deg».

### 3. Del på hele vinduet

Bidrag i prosent = sum ÷ (anbefalt per dag × antall dager i vinduet). Del aldri bare på dagene som har planlagte måltider (eks. 1).

| Stoff | Vindu | Hvorfor |
|---|---|---|
| Alle | 7 sammenhengende dager | Referanseverdiene gjelder minst en uke. En enkelt dag vurderes ikke |
| Vitamin A, D og B12, jod, selen | 7 dager, og 28 dager når registreringen finnes | Mye kommer fra få matvarer. En torskemiddag gir 42 % av ukas jod (eks. 1). 28 dager er et praktisk valg, ikke et tall fra kilden |
| Fisk og rødt kjøtt (gram) | 7 dager | Kostrådene er gitt per uke [9] |
| Grønnsaker, frukt og bær, fullkorn (gram) | Snitt per dag over 7 dager | Kostrådene er gitt per dag [9] |

### 4. La manglende tall styre konklusjonen

Hver sum lagres med `complete` og hvilke matvarer som mangler tall. For `complete_diet`:

| Type referanse | Kjent sum | Alle tall finnes | Noe mangler |
|---|---|---|---|
| Anbefalt nivå (RI, AI, nedre grense) | på eller over | `reaches` | `reaches` |
| | under | `below` | `unknown` |
| Øvre grense (salt) | over | `above` | `above` |
| | på eller under | `within` | `unknown` |

Dette er ren logikk: det som mangler, kan bare øke summen (eks. 2 og 5). For de to andre omfangene er konklusjonen alltid
`contribution`. Tre unntak og presiseringer:

- **Folat, vitamin C og andre B-vitaminer i varmebehandlet mat:** summen kan også være for *høy*, siden oppskriftene regnes fra rå
  råvarer. Vis «omtrent, regnet fra rå varer», og gi `unknown` i stedet for `reaches` til koketap er med i beregningen.
- **Energiprosent** (fett, mettet fett, karbohydrat, protein): forholdet kan gå begge veier når noe mangler. Krev komplette tall for både
  stoffet og energien, ellers `unknown`.
- **Tilsatt sukker:** totalt sukker kan ikke måles mot grensen for tilsatt sukker. Mangler tilsatt sukker, er svaret `unknown`.

`below` på et stoff med AI vises som «under anbefalt nivå, sier lite om du får nok».

### 5. Velg referanse

- Bruk profilene i Matvaretabellens `rda.json` når brukeren selv har valgt alder og kjønn. Ellers «Generell 18–70 år», og si det.
- **Ikke bruk energitallene i profilene.** De bygger på ulike aktivitetsnivåer uten system (menn 51–70 år: 7015 kJ, sengeliggende.
  Menn 70+: 11 287 kJ, stående arbeid). Energi vises som mengde uten vurdering.
- Ikke vis konklusjoner for spedbarn, gravide og ammende, eller ved sykdom som krever egen diett. Vis mengder og henvis til
  helsepersonell.

### 6. Vis dette

Mengde og prosent per stoff med to gjeldende siffer. Ingen samlet prosent: et overskudd av jod gjør ikke opp for lite jern. Foreslåtte
stoffer i kortvisningen er fiber, jern, kalsium, folat, vitamin D, jod og selen, som er dem Norkost 4 peker på. Salt vises som øvre grense.

Setninger appen ikke skal bruke: «dekker behovet ditt», «du mangler», «næringsmessig komplett», «balansert uke».

## Fire begreper som ikke må blandes

| | Spørsmål | Regnes av | Finnes i dag |
|---|---|---|---|
| **Helseskår** | Hvor gunstig er sammensetningen av denne retten? | 100 g av retten, og salt per porsjon | Ja, `health-recipe@1.3.0` |
| **Næringsdekning** | Hvor mye gir maten av det en person trenger? | Spiste gram per person over tid | Nei. Mengde per porsjon og «% av anbefalt» finnes |
| **Kostholdskvalitet** | Ligner kostholdet på kostrådene? | Gram per matvaregruppe over en uke | Nei. Målene ligger i `kostradAnchors.ts` |
| **Variasjon** | Er maten forskjellig nok, og gjentas den? | Antall ulike matvarer, grupper og retter | Nei |

- En rett med høy helseskår kan bidra lite til dekningen, og omvendt. Skåren kjenner ikke mengden som spises.
- Helseskåren skal ikke gi snitt over uka. Skal en meny få en kvalitetsvurdering, regnes den fra samlet mat (eks. 6).
- Kostholdskvalitet vises som mål i gram («fisk: 300 av 300–450 g denne uka»), ikke som ny skår. For utvalgte måltider er også dette et bidrag.
- Variasjon er et brukerønske og beskrives i antall. Den er ikke bevis for dekning.

## Hva som overlapper

| Mål | Inneholder allerede |
|---|---|
| Etikk (rett) | Helse 0,30, miljø 0,35 og dyrevelferd 0,35, og tak ved svært lav miljø- eller velferdsskår |
| Helse (rett) | Fiber, protein og mikronæring (35 %), salt, mettet fett, sukker og energitetthet (35 %), forhold mellom næringsstoffer (20 %), matvaregruppe etter kostrådene (10 %) |
| Miljø (rett) | Klima, areal, vann, naturmangfold, forurensning og sprøytemidler |
| Næringsdekning | De samme næringsstoffene som i helse, men etter mengde |
| Kostholdskvalitet | De samme matvaregruppene som de 10 prosentene i helse |
| Matsvinn | Penger og klima, når pris og utslipp regnes av det som kjøpes og ikke av det som spises |

## Regler mot dobbelttelling

1. **Krav først.** Allergener, låste måltider og andre absolutte krav avgjøres før noe sammenlignes. Ingen skår veier opp for et brudd.
2. **Etikk eller delene, aldri begge.** Velger brukeren etikk, brukes bare den. Velger brukeren helse, miljø eller dyrevelferd, brukes de, og
   etikk vises som opplysning. Ellers kommer et mål inn uten at brukeren ba om det og kan snu svaret (eks. 7).
3. **Klima og miljøskår er ett mål.** Kilo CO₂e forklarer miljø, men får ikke egen vekt i tillegg.
4. **Ett helsemål om gangen i rangeringen.** For utvalgte måltider brukes helseskåren. For et komplett kosthold brukes dekning og kostholdskvalitet i
   stedet, og helseskåren forklarer enkeltretter.
5. **Svinn regnes på samme grunnlag som pris og miljø.** Regnes pris og utslipp av det som kjøpes, ligger svinnet alt inne. Vis svinnet
   likevel, men gi det bare egen vekt når pris og miljø regnes av det som spises.
6. **Ingen skjult totalsum.** Vis hvert mål i sin egen enhet, og forklar hva brukeren vinner og taper mellom to eller tre menyer.
7. **Ikke vurdert er ikke lavt.** Sammenlign på målene begge menyer har, og si hva som mangler.

## Funn i dagens løsning

Ingen av dem hindrer etappe 1. De bør avklares før etappe 6.

1. **Vitamin A måles med ulike enheter.** Appen henter innholdet i RAE, men referansen er oppgitt i RE. Matvaretabellen viser prosent bare for RE.
   For grønnsaker er RE omtrent dobbelt så høyt (kokt brokkoli 22 mot 11), så appen viser for lav prosent. Vitamin A bør holdes utenfor dekning til det er rettet.
2. **Referansene kan hentes maskinelt.** Dokumentasjonen sier at Matvaretabellens API ikke har dem. `rda.json` har 24 profiler. Kilden er godkjent for næring.
3. **«Generell 18–70 år» avviker** fra appens håndskrevne tall for jern (10,8 mot 12 mg), vitamin D (14 mot 10 µg) og salt (6 mot 5 g).
   14 µg vitamin D er selv påfallende, siden alle voksenprofilene under 70 år har 10 µg. Ikke bytt dette tallet uten å spørre kilden.

## Hull

- Helsedirektoratets nettsider er ikke tilgjengelige fra arbeidsmiljøet. [1], [3], [8] og [9] er lest gjennom søkeutdrag, ikke i helhet. Tall som brukes i
  beregninger, er derfor hentet fra Matvaretabellen.
- Gjennomsnittsbehov (AR) og øvre trygge inntak (UL) er ikke med. Vi fant ikke hele tabellen. AR trengs bare hvis appen skal anslå sannsynlighet for for lavt inntak, og det
  anbefaler vi ikke.
- Tap ved koking per næringsstoff mangler. Det finnes europeiske faktorer (EuroFIR), men de er ikke vurdert som kilde.
- Opptak (for eksempel jern fra planter og kjøtt) er ikke med. Det må stå som forbehold.

## Valg Peder må ta før etappe 5 og 6

| # | Spørsmål | Anbefaling |
|---|---|---|
| 1 | Skal appen gi en samlet ernæringsskår for en uke? | Nei. Vis hvert stoff og hvert kostråd for seg |
| 2 | Skal appen noen gang si at noen får nok eller for lite? | Nei. Bare «planen når» eller «ligger under» anbefalt nivå, og bare for et bekreftet komplett kosthold |
| 3 | Skal etikk holdes utenfor når brukeren prioriterer helse, miljø eller dyrevelferd? | Ja. Vis den som opplysning |
| 4 | Hvilke stoffer vises først? | Fiber, jern, kalsium, folat, vitamin D, jod, selen, og salt som øvre grense |
| 5 | Skal brukeren kunne lagre alder og kjønn for å få riktig referanse? | Ja, frivillig. Ikke graviditet eller sykdom i første versjon |
| 6 | Saltgrense 5 g (dagens tall i appen) eller 6 g (Matvaretabellen)? | Behold 5 g til kilden er lest i helhet |

## Kilder

1. Helsedirektoratet, [Referanseverdier: bakgrunn og formål](https://www.helsedirektoratet.no/rapporter/referanseverdier-for-energi-og-naeringsstoffer/bakgrunn-og-formal)
2. Matvaretabellen, [`foods.json`](https://www.matvaretabellen.no/api/nb/foods.json) og [`rda.json`](https://www.matvaretabellen.no/api/nb/rda.json), Mattilsynet, hentet 27.12.2026
3. Helsedirektoratet, [Vitaminer og mineraler ved planlegging av kosthold](https://www.helsedirektoratet.no/rapporter/referanseverdier-for-energi-og-naeringsstoffer/anbefalinger-om-energi-og-naeringsstoffer-ved-planlegging-av-kosthold/vitaminer-og-mineraler)
4. Institute of Medicine 2000, [Dietary Reference Intakes: Applications in Dietary Assessment](https://www.nationalacademies.org/read/9956/chapter/5) (søkeutdrag)
5. Basiotis m.fl. 1987, [Number of days of food intake records required](https://pubmed.ncbi.nlm.nih.gov/3655942/) (søkeutdrag)
6. Freedman m.fl. 2008, [A population's mean Healthy Eating Index-2005 scores](https://pmc.ncbi.nlm.nih.gov/articles/PMC2581886) (søkeutdrag)
7. [Ungdom i Manila](https://actamedicaphilippina.upm.edu.ph/index.php/acta/article/view/7888) og [eldre på Sri Lanka](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3470944/) (søkeutdrag)
8. Helsedirektoratet, [Norkost 4, energi og næringsstoffer](https://www.helsedirektoratet.no/rapporter/norkost-4/resultater/inntak-av-energi-og-naeringsstoffer)
9. Helsedirektoratet, [Kostråd for befolkningen](https://www.helsedirektoratet.no/faglige-rad/kostradene-og-naeringsstoffer/kostrad-for-befolkningen)

Kilde 4–7 er bakgrunn for metoden. De er ikke i kilderegisteret, og ingen tall fra dem brukes i appen.
