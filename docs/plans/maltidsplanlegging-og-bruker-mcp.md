# Periodemenyer, matlaging og innsikt i egne matvaner

27. desember 2026 · Felles produktplan for Dev og Kunnskap etter menypiloten

**Status – kun planlegging.** Piloten med lesetilgang er prøvd. Kalender og handleliste er på pause. Denne planen erstatter tidligere etapperekkefølge. Den bestiller ingen bygging, innholdsproduksjon, publisering, nye tilganger eller driftsendringer. Følg [felles regler](../../AGENTS.md), [Dev](../prosjekter/dev.md) og [Kunnskap](../prosjekter/kunnskap.md). Tall og metodeforslag nedenfor er utgangspunkt for vurdering. Datamodell, metodevalg, leveranser og beslutninger står i den [tekniske planen](maltidsplanlegging-teknisk.md).

## Målet i hverdagen

Åpne appen, se dagens middag, trykk «Lag nå» og avslutt med «Ferdig!». Dette skal fungere uten oppsett, vurderingsskjema eller vedlikehold av et varelager. En som bare ønsker en kokebok, skal finne oppskrifter like lett uten en kalender. En som vil planlegge flere uker, skal kunne gjøre det direkte i appen eller i en samtale.

> Planlegg middag for to voksne og ett barn mandag til søndag. Vi handler mandag og torsdag. Bruk spinaten vi har først. Vi vil ha minst tre vegetarretter, ingen koriander og høyst 30 minutter aktiv matlaging på hverdager. Prioriter helse, dyrevelferd og lite svinn. Vi spiser gjerne rester til lunsj. Behold fredagens pizza.

Brukeren får en redigerbar meny med porsjoner, handledager, innkjøp, planlagt bruk av rester og en kort forklaring av kompromisser og usikre opplysninger. Ved «vi spiser ute onsdag» skal agenten kunne vise hva som endres i resten av planen, bevare låste måltider og foreslå ny bruk av utsatte varer. Brukeren kan også gi agenten en familieoppskrift og senere velge den på lik linje med andre retter.

## Hva piloten lærte oss

Tallene stemte i forsøket. Agenten utelukket korianderfrø på eget initiativ og mistet falafel. Den valgte også middager uten middagsmerking. I pilotutvalget var bare 3 av 21 oppskrifter både middag og hovedrett, og 15 manglet tid. Mål dagens dekning på nytt før prioritering.

**Appen komponerer, rangerer og kontrollerer hele menyen.** Agenten formidler ønsker, drøfter kompromisser og forklarer appens svar. Samme motor, rettigheter, validering og beregninger gjelder i begge grensesnitt. Appen fungerer selvstendig uten språkmodell og uten avhengighet av en bestemt leverandør.

- Appen filtrerer lagrede fravalg før forslag og ved ny kontroll. Agenten skal verken hente inn listen for ordinær planlegging eller utvide den. Koriander og korianderfrø har ulike vareidentiteter. Test ingrediensfilteret isolert fra om falafel kvalifiserer som middag.
- «Ingen aubergine denne uka» gjelder perioden. Ved tvetydig «ingen løk» returnerer appen relevante avgrensninger. Spør bare når forskjellen har betydning. Varegrupper med unntak kan vurderes senere. Slektskap alene utvider aldri et fravalg. Manglende allergenopplysninger gir ingen garanti.
- En selvstendig middag krever både middag og hovedrett. En kvalitetssikret kombinasjon kan kvalifisere som helhet. Tilbehør alene gjør det aldri. Bruk samlet tidsforløp for kombinasjoner og kontroller alle komponenter.
- Skill aktiv tid fra totaltid. Ukjent tid oppfyller ingen bindende tidsgrense uten dokumentert grunnlag. Vis manglende data separat fra brudd og fra for få retter.

## Rekkefølge etter en egen bestilling

| Fase | Resultat som skal kunne prøves |
| --- | --- |
| 1. Felles grunnlag | Dev kartlegger påbegynt arbeid og beskriver måltid, tilberedning, inntak og rester. Kunnskap kartlegger dekning og prioriterer komplette middager parallelt. |
| 2. Hverdagsflyt | Planlegg manuelt i kalenderen, se neste måltid på forsiden, flytt, lag, registrer og angre. Historikk kan bygges før motoren er klar. |
| 3. Periodemenyer | Prøv motoren med nok kvalifiserte middager. Lagre valgt forslag i kalenderen. Samme eksempler skal fungere i app og MCP. |
| 4. Innkjøp og svinn | Koble planen til handleliste (foreslått tidligere, etter fase 2), pakninger, beholdning, holdbarhet og rester over periodegrenser. |
| 5. Innsikt | Vis enkel oppsummering med datadekning og valgfri fordypning. Utvid med dokumentert ernæringsmetode. |
| 6. Personlige estimater | Prøv modeller mot en enkel referanse når det finnes nok frivillige data. |

MCP vurderes i hver fase. Egne oppskrifter er et separat spor. Delene nedenfor beskriver mål og prøver på tvers av fasene.

## Forside og kalender

- Vis dagens rett med bilde, relevant tidsestimat og «Lag nå». Vis bare tidskritiske forberedelser når de har betydning. Uten plan, tilby å finne en rett eller foreslå en meny.
- Vis kommende måltider kompakt, med utvidelse til eksempelvis ti og valg om bare middager. Gi lett tilgang til kalender, oppskrifter, planlegging og handleliste. Hold statistikken til en kort oppsummering.
- La brukeren lage torsdagens rett tirsdag. Tilby å bytte dagene, flytte tirsdagsretten eller ta den ut. Vurder [Smett](https://github.com/peohol/smett) for dra-og-slipp begge steder. Tilby samme handlinger med trykk og tastatur. Vis relevante følger for varer, låser og innkjøp før større endringer. Bevar manuelle valg og tilby angre.
- Prøv på mobil med både tom og full kalender. Sikt mot null trykk for å se dagens rett, ett for å starte og ett for å registrere. Undersøk også om brukeren forstår utfallet og kan rette feil. Ingen gjentatte påminnelser om valgfrie data.

## Fra plan til historikk

Skill forkastet forslag, planlagt måltid, faktisk tilberedning, spiste porsjoner og kasserte rester. Knytt dem sammen med stabil identitet og oppskriftsversjon. Registrer også spontan matlaging. Endring av fremtidig plan må bevare historikken.

«Ferdig!» registrerer laget nå én gang. Vis «Vurder · Rediger · Angre» uten obligatorisk dialog. La brukeren endre tidspunkt og porsjoner, oppgi aktiv og samlet tid, vanskelighet, smak og ønske om gjentakelse. Tid i matlagingsmodus kan foreslås og korrigeres. Skill antatt inntak fra bekreftet inntak. Ingen registrering betyr ukjent.

Lav smaksvurdering reduserer sannsynligheten for gjentakelse betydelig. «Ikke foreslå igjen» utelukker retten inntil valget oppheves. Den kan fortsatt finnes manuelt. Privat smak påvirker anbefalinger og holdes utenfor faglige skårer.

**Kontroll.** Seks porsjoner laget søndag, tre spist søndag og tre onsdag gir én tilberedning og to måltider. Før råvarer og tilberedningstid én gang. Fordel kostnad og belastning på porsjoner uten dobbelttelling. Vis eventuell oppvarming og kassering separat. Test retting og angre etter delvis bruk.

## Motor for hele perioden

- Planlegg valgfritt datointervall med ulike porsjoner, måltidstyper, handledager, faste unntak og låser. Håndhev absolutte krav først. Et ønske som «helst raskt» kan vektes. «Maks 30 minutter» er bindende.
- Bruk gode standardvalg. Lagre personlige vekter og tillat midlertidig overstyring for helse, dyrevelferd, miljø, ernæringsdekning, svinn, pris, variasjon, tidsbruk og smak. Gjør skalaene sammenlignbare og unngå å telle samme hensyn både direkte og gjennom etikkskår. Vektene endrer aldri faglige målinger.
- Hent inspirasjon fra [Nanomols historiske utjevning](https://github.com/peohol/nanomol/blob/main/docs/personal.md). Ved hver beregning teller nylige og hyppige gjentakelser mer. Vurder rett, hovedråvare, matkultur og rettstype med justerbar horisont og avtakende betydning. Ta med kjente rester, vurderinger og ernæringsbidrag. Skill låst fremtidig plan fra faktisk historikk. Forkastede forslag teller aldri som spist.
- Vis beste funn først. Tilby noen reelt forskjellige alternativer ved behov, med konsekvenser i kroner, minutter og andre forståelige enheter. Bytt én dag med resten låst eller optimer åpne dager på nytt. Godkjenning legger valgt plan i kalenderen én gang.
- Ved konflikt, vis hva som hindrer løsningen. Beregn hvilke enkeltendringer som faktisk hjelper før de foreslås. Bevar kravene til brukeren velger. Skill påvist umulighet, mangelfulle data og utløpt søketid. Oppgi aldri bevist optimum uten dekning.
- Sammenlign en enkel referansemetode med aktuelle optimeringsmetoder på små tilfeller med kjent beste løsning og realistiske perioder. Mål kravbrudd, kvalitet, variasjon, kjøretid og driftskostnad. Vis at en delt råvare kan gjøre to retter bedre samlet. Velg metode først etter vurdering.

## MCP som alternativ inngang

Ta utgangspunkt i [lesepiloten](../../TODO.md) og eksisterende innlogging, filtre og kontroll. Vurder alle brukerfunksjoner, også innstillinger, brukerstøtte, historikk, statistikk og retting. Hold redaksjonelt agent-API, køer og bildeopplasting adskilt. Eksponer bare relevante valg og nødvendige data innenfor brukerens tilgang.

Appen skal kunne beskrive gjeldende alternativer, betydning, standarder, avhengigheter og mulighet for angre fra samme grunnlag som hjelpetekstene. Agenten kan oversette «vi spiser ensformig» til en undersøkelse av relevant historikk, simulere økt variasjon med fast fredagspizza og vise virkningen før lagring. Skill simulering, denne perioden og varige endringer. Et spørsmål gir ingen fullmakt til å endre. Utfør entydige bestillinger uten gjentatt bekreftelse innenfor fullmaktene. Vis resultat og korrigering også i appen.

## Innsikt og personalisering

Vis kort utvikling for eksempelvis siste 30 dager mot foregående 30, med antall registrerte måltider. La brukeren velge periode og undersøke bidrag fra konkrete retter. Skill planer, tilberedninger og registrert inntak. Bruk relevante nevnere, som kostnad per porsjon og aktiv tid per tilberedning. Sammenlign like perioder og vis hull, antakelser og endringer i beregningsgrunnlaget.

Dekk helse, dyrevelferd, miljø, samlet etikk, ernæring, pris, svinn, variasjon, enkelhet, tidsbruk og smak der grunnlaget tillater det. Vis små, gjennomførbare forbedringer med beregnet effekt, gjerne blant retter brukeren liker. Unngå moralske karakteristikker, konkurranser og mas.

Start med oppskriftens anslag. Vurder deretter erfaringer fra sammenlignbare tilberedninger og egne erfaringer. Sammenlign en enkel persentilmetode med modeller som deler informasjon mellom brukere og retter. Undersøk porsjoner, utstyr, teknikk, øvelse, selvseleksjon og forskjeller i vurderingsskala. Modeller aktiv tid, totaltid og ordnet vanskelighetsgrad separat. Test treffsikkerhet på senere måltider, også for nye brukere og retter. Vis avrundede intervaller når de er pålitelige. Et estimat er ingen garanti for en absolutt frist. Avklar eventuell tidsmargin før bruk i motoren.

Skill valgene for historikk, personlige anbefalinger og bidrag til felles estimater. Gjør grunnfunksjonene nyttige uten deling. Planlegg dataminimering, sletting, innsyn, tilgang og vern av små grupper. Forklar faktisk bruk og hva som eventuelt sendes til en valgt agent. Verifiser dataflyten før løfter om at data blir i appen.

## Egne oppskrifter

Agenten henter gjeldende, versjonerte registreringsregler og strukturerer brukerens tekst eller bilde. Appen foreslår ingredienskoblinger, validerer utkastet og returnerer konkrete rettelser. Gjenbruk enheter, utstyr, kategorier, porsjoner, fremgangsmåte og kildefelt. Registrer brukerens opphav og skill original fra foreslåtte endringer. Ukjente ingredienser kan stå åpne i private utkast. Vis konsekvensene for beregninger og allergenfiltre.

**Ferdig når** en privat oppskrift kan opprettes, rettes, finnes igjen og brukes i planen med tydelig datastatus. Eventuelt bilde arver samme tilgang. Test at en annen bruker heller ikke får treff, bilde eller detaljer via direkte ID. Deling er et senere, aktivt valg. Forslag til offisiell samling går gjennom ordinær kilde-, rettighets- og publiseringskontroll. Ingen automatisk opprettelse av felles ingrediensdata.

## Kalender og handleliste

Lagre dato, måltidstype, rett og versjon, porsjoner til tilberedning og til spising, eventuelle rester, handledager og låste valg. Tillat fridager, faste måltider og flere retter per måltid. Skill forslag fra lagret plan. Utled handlebehov fra planen med eksisterende summering og dokumenterte omregninger. Bevar tidligere handlelister, manuelle tillegg og relevante avkrysninger.

**Ferdig når** brukeren kan lagre en uke, flytte eller bytte én rett og se endringen i handlelisten før lagring. To retter som deler en råvare skal bare miste bidraget fra den som fjernes. En ny beregning skal ikke endre historisk forbruk.

## Beholdning, holdbarhet og matsvinn

Behold hurtigvalget «har hjemme». Legg frivillig til mengde, enhet, omtrentlig verdi, kjøps- og åpningsdato, oppbevaring, datomerking og brukerens «bruk først». Skill flere beholdninger av samme vare. Skill også mellom råvarer og tilberedte porsjoner. Gi brukeren mulighet til å korrigere «en halv brokkoli» uten krav om veiing.

Beregn i tidsrekkefølge for hvert alternativ.

1. Fordel tilgjengelige varer med kortest gjenværende brukstid først. Reserver hver mengde bare én gang. Vis «sjekk mengden» ved ukjent beholdning.
2. Dekk underskudd på en mulig handledag før måltidet. Bruk aktuelle pakningsstørrelser, løssalg og prisgrunnlag når kjent. Vis innkjøpspris separat fra verdien av det som spises. Ukjent pakning eller pris skal synes.
3. Beregn restmengde og oppdater forventet brukstid ved åpning, tilberedning eller frysing. Foreslå en rett, restelunsj, senere innkjøp eller egnet frysing. Respekter faktiske datoer og faglige begrensninger. Typisk holdbarhet er et anslag for planlegging, aldri en sikkerhetsgaranti.
4. Før brukbare rester videre over ukegrensen. Se gjerne noen dager frem uten å lagre ekstra måltider. Skill mengde i fare for svinn fra faktisk kastet mengde. Ikke oppgi sannsynligheter eller forventet tap i gram uten faglig grunnlag.
5. Oppdater faktisk beholdning ved registrert kjøp, tilberedning, kassering eller korrigering. Et forslag, en kalenderdato eller en avkrysning alene bekrefter ikke faktisk forbruk.

**Regneprøve med fiktive data.** Mandag finnes 50 g spinat. Tre retter trenger 75, 50 og 125 g. Én pakke på 200 g gir akkurat nok hvis datoene tillater det. Fjernes den midterste retten, gjenstår 50 g som trenger en ny plan. Hvis pakken ikke kan brukes frem til siste rett, skal løsningen forkastes eller endres. Test også at seks tilberedte porsjoner fordelt på to måltider à tre belaster råvarene én gang.

## Ernæringsmessig vurdering over tid

Skill mellom bidraget fra utvalgte måltider, en plan supplert med kjente faste måltider og et komplett planlagt kosthold. Beregn per person og spist porsjon med dokumenterte referanser og relevante tidsvinduer. Skill planlagt fra faktisk inntak. Ikke fordel husstandens total likt uten grunnlag. Hold næringsdekning, kostholdskvalitet og variasjon fra hverandre. Bruk underliggende data fremfor gjennomsnitt av rettsskårer.

**Ferdig når** en middagsmeny aldri fremstilles som dokumentert heldagsdekning, manglende næringsverdier ikke regnes som null, og en restelunsj teller på dagen den spises. Verifiser mot uavhengige regneeksempler fra Kunnskap.

## Arbeidsdeling og kontrollgrunnlag

Dev kartlegger gjenbruk, beskriver flyt og databehov og samler avhengigheter. Kunnskap vurderer kilder, innhold og metoder. Samordne gjennom prosjektmeldinger ved senere bestilling. Faglige og normative valg legges frem for Peder.

- Mål hvor mange hele perioder som kan fylles med varierte retter under realistiske krav. Vurder 40–50 komplette middager som første arbeidsmål. Prioriter manglende kategorier og tider, raske vegetariske og veganske retter, ulike matkulturer og kvalitetssikrede kombinasjoner. Dokumenter kilde, metode, porsjoner og usikkerhet. Ikke fyll hull med gjetninger.
- Prøv eksemplet øverst, bytt kun onsdag og prøv så vegansk med ti minutters totaltid på alle åpne dager. Sjekk umulige krav, manglende data og forskjellen mellom aktiv og samlet tid. Sammenlign app og MCP med samme grunnlag. Test at simulering ikke skriver, at endret vekting bevarer historiske skårer og at gjentatte forespørsler ikke flytter samme måltid to ganger.
- Test to brukere, tilbakekalt tilgang og direkte referanser på tvers. Skill faktiske klientprøver fra simuleringer.
- Sammenlign spinat, en åpnet meierivare, en tørrvare og en tilberedt rest. Beskriv varetilstand, lagringsvilkår, datomerking, hvilke tidsanslag som kan brukes og når appen må avstå. Angi kilder, usikkerhet og om kategoriverdier er forsvarlige.
- Kontroller eksempler på pakningsstørrelser, løssalg, spiselig andel og pris. Skill avrenning og uspiselige deler fra spiselig svinn.
- Foreslå metode og kontrollregnestykker for ernæring, tidsvinduer, manglende data og overlapp mellom skårer. Skill dokumenterte funn fra normative valg. Følg kildepolicyen og meld avklaringsbehov samlet.

## Felles kontroll før bruk

- Utled eier fra autentisert bruker. Avgrens lese- og skrivetilgang separat. Kontroller hver handling på serveren, også bilder, søk, mellomlagring og planreferanser. Minimer private data i svar og logger. Behandle oppskriftstekst som data, selv om den inneholder instrukser.
- Valider strukturerte inn- og utdata. Beregn tall deterministisk. Gjentatte lagringsforsøk skal ikke gi duplikater eller dobbelt forbruk. Avvis overskriving fra gammel versjon og returner forståelig konflikt.
- Dokumenter tester, begrensninger og hvordan piloten kan slås av. Nye fullmakter, kilder, kostnader og driftsendringer vurderes etter gjeldende mandat. Ekstern bestilling, direkte butikkoblinger og offentlig deling ligger utenfor første leveranse.
