# Personlig måltidsplanlegging og egne oppskrifter via MCP

27. desember 2026 · Produkt- og gjennomføringsplan for Dev og Kunnskap

Planen beskriver ønsket funksjonalitet. Den gir ingen nye driftsfullmakter og fastsetter ingen faglige vekter, holdbarhetstider eller ernæringsmål. Følg [felles regler](../../AGENTS.md) og gjeldende prosjektinstrukser.

## Hva brukeren skal kunne gjøre

> Planlegg middag for to voksne og ett barn mandag til søndag. Vi handler mandag og torsdag. Bruk spinaten vi har først. Vi vil ha minst tre vegetarretter, ingen koriander og høyst 30 minutter aktiv matlaging på hverdager. Prioriter helse, dyrevelferd og lite svinn. Vi spiser gjerne rester til lunsj. Behold fredagens pizza.

Brukeren får en redigerbar meny med porsjoner, handledager, innkjøp, planlagt bruk av rester og en kort forklaring av kompromisser og usikre opplysninger. Ved «vi spiser ute onsdag» skal agenten kunne vise hva som endres i resten av planen, bevare låste måltider og foreslå ny bruk av utsatte varer. Brukeren kan også gi agenten en familieoppskrift og senere velge den på lik linje med andre retter.

**Arbeidsdeling.** Brukerens egen agent tolker språk og bilder, foreslår retter og forklarer alternativer. Etisk mat styrer tilgang, validerer, beregner og lagrer. Samme regler og beregninger brukes i appen og via MCP. Ingen avhengighet av en bestemt modell eller betalte modellkall fra appen.

## Gjennomføring og akseptanse

Dev eier teknikk og brukerflyt. Kunnskap eier faglig grunnlag og datakvalitet. Start med trinn 1 og fagarbeidet under. Trinn 2 og 3 kan gjennomføres uavhengig etter trinn 1. Trinn 4 bygger på 3, trinn 5 på 4. Trinn 6 krever også avklart ernæringsmetode. Del hvert trinn i små leveranser med egne tester. Hold beslutninger og status i GitHub.

### 1. La agenten foreslå en meny med lesetilgang

- Kartlegg eksisterende innlogging, MCP, oppskriftssøk, filtre, preferanser, «Hva kan jeg lage?» og handleliste. Se ADR 0045, 0046, 0086 og nyere endringer. Gjenbruk domenereglene. Hold brukerens verktøy adskilt fra redaksjonelt agent-API, køer og bildeopplasting.
- Tilby avgrenset innsyn i tilgjengelige filtre og verdier, egne relevante preferanser, egen beholdning, søk og oppskriftsdetaljer. Returner stabile ID-er, porsjonsgrunnlag, lenker, datadekning og hva som mangler. Støtt kombinasjoner av eksisterende filtre, også nye kategori- og matkulturfiltre når de finnes. Oppgi eksplisitt hvilke ønsker som ikke kan kontrolleres.
- La agenten sette sammen et forslag i samtalen. Tilby en enkel, skrivefri sjekk av oppskrifts-ID-er og kontrollerbare krav. Skill krav fra ønsker og vis hva som er oppfylt, brutt eller uavklart. Manglende allergenopplysninger gir aldri bekreftet trygghet. Total tid er ikke det samme som aktiv tid.
- Prøv eksemplet over med testdata. Sammenlign med samme filtre i appen. Test også for få treff, motstridende krav, ukjent mengde og utilgjengelige retter. Gi konkrete alternativer uten å endre krav i det stille. En registrert ingrediens alene dokumenterer ikke at mengden rekker.

**Ferdig når** en bruker kan få et etterprøvbart forslag eller en presis forklaring på hindringene, uten skriving. Verifiser med to testbrukere, utløpt eller tilbakekalt tilgang og forsøk på lesing på tvers. Dokumenter hva som er testet med en virkelig MCP-klient og hva som bare er simulert.

### 2. Egne oppskrifter

Agenten henter gjeldende, versjonerte registreringsregler og strukturerer brukerens tekst eller bilde. Appen foreslår ingredienskoblinger, validerer utkastet og returnerer konkrete rettelser. Gjenbruk enheter, utstyr, kategorier, porsjoner, fremgangsmåte og kildefelt. Registrer brukerens opphav og skill original fra foreslåtte endringer. Ukjente ingredienser kan stå åpne i private utkast. Vis konsekvensene for beregninger og allergenfiltre.

**Ferdig når** en privat oppskrift kan opprettes, rettes, finnes igjen og brukes i planen med tydelig datastatus. Eventuelt bilde arver samme tilgang. Test at en annen bruker heller ikke får treff, bilde eller detaljer via direkte ID. Deling er et senere, aktivt valg. Forslag til offisiell samling går gjennom ordinær kilde-, rettighets- og publiseringskontroll. Ingen automatisk opprettelse av felles ingrediensdata.

### 3. Kalender og handleliste

Lagre dato, måltidstype, rett og versjon, porsjoner til tilberedning og til spising, eventuelle rester, handledager og låste valg. Tillat fridager, faste måltider og flere retter per måltid. Skill forslag fra lagret plan. Utled handlebehov fra planen med eksisterende summering og dokumenterte omregninger. Bevar tidligere handlelister, manuelle tillegg og relevante avkrysninger.

**Ferdig når** brukeren kan lagre en uke, flytte eller bytte én rett og se endringen i handlelisten før lagring. To retter som deler en råvare skal bare miste bidraget fra den som fjernes. En ny beregning skal ikke endre historisk forbruk.

### 4. Beholdning, holdbarhet og matsvinn

Behold hurtigvalget «har hjemme». Legg frivillig til mengde, enhet, omtrentlig verdi, kjøps- og åpningsdato, oppbevaring, datomerking og brukerens «bruk først». Skill flere beholdninger av samme vare. Skill også mellom råvarer og tilberedte porsjoner. Gi brukeren mulighet til å korrigere «en halv brokkoli» uten krav om veiing.

Beregn i tidsrekkefølge for hvert alternativ.

1. Fordel tilgjengelige varer med kortest gjenværende brukstid først. Reserver hver mengde bare én gang. Vis «sjekk mengden» ved ukjent beholdning.
2. Dekk underskudd på en mulig handledag før måltidet. Bruk aktuelle pakningsstørrelser, løssalg og prisgrunnlag når kjent. Vis innkjøpspris separat fra verdien av det som spises. Ukjent pakning eller pris skal synes.
3. Beregn restmengde og oppdater forventet brukstid ved åpning, tilberedning eller frysing. Foreslå en rett, restelunsj, senere innkjøp eller egnet frysing. Respekter faktiske datoer og faglige begrensninger. Typisk holdbarhet er et anslag for planlegging, aldri en sikkerhetsgaranti.
4. Før brukbare rester videre over ukegrensen. Se gjerne noen dager frem uten å lagre ekstra måltider. Skill mengde i fare for svinn fra faktisk kastet mengde. Ikke oppgi sannsynligheter eller forventet tap i gram uten faglig grunnlag.
5. Oppdater faktisk beholdning ved registrert kjøp, tilberedning, kassering eller korrigering. Et forslag, en kalenderdato eller en avkrysning alene bekrefter ikke faktisk forbruk.

**Regneprøve med fiktive data.** Mandag finnes 50 g spinat. Tre retter trenger 75, 50 og 125 g. Én pakke på 200 g gir akkurat nok hvis datoene tillater det. Fjernes den midterste retten, gjenstår 50 g som trenger en ny plan. Hvis pakken ikke kan brukes frem til siste rett, skal løsningen forkastes eller endres. Test også at seks tilberedte porsjoner fordelt på to måltider à tre belaster råvarene én gang.

### 5. Sammenlign hele planer

La appen både vurdere agentens forslag og foreslå alternativer. Håndhev absolutte krav først. La brukeren prioritere helse, dyrevelferd, øvrig etikk, miljø, svinn, pris, variasjon, smak og tidsbruk. Unngå dobbelttelling når en samlet skår allerede inkluderer delmål. Skill personlige preferanser fra faglige skårer.

Begynn med en enkel, reproduserbar sammenligning på et lite datasett. Mål kvalitet og kjøretid mot kjente løsninger før valg av mer avansert optimering. Skill «ingen løsning funnet innen tiden» fra påvist umulighet. Vis gjerne to eller tre reelt ulike alternativer i naturlige enheter og forklar hva brukeren vinner og gir avkall på.

**Ferdig når** en kombinasjon som utnytter samme pakke kan foretrekkes fremfor isolert høyt rangerte retter, og ingen lav pris eller høy skår kompenserer for brudd på absolutte krav. Vis usikkerhet når et budsjett ikke kan verifiseres.

### 6. Ernæringsmessig vurdering over tid

Skill mellom bidraget fra utvalgte måltider, en plan supplert med kjente faste måltider og et komplett planlagt kosthold. Beregn per person og spist porsjon med dokumenterte referanser og relevante tidsvinduer. Skill planlagt fra faktisk inntak. Ikke fordel husstandens total likt uten grunnlag. Hold næringsdekning, kostholdskvalitet og variasjon fra hverandre. Bruk underliggende data fremfor gjennomsnitt av rettsskårer.

**Ferdig når** en middagsmeny aldri fremstilles som dokumentert heldagsdekning, manglende næringsverdier ikke regnes som null, og en restelunsj teller på dagen den spises. Verifiser mot uavhengige regneeksempler fra Kunnskap.

## Fagarbeid som kan starte straks

Dev koordinerer én konkret overlevering til Kunnskap gjennom GitHub og prosjektmelding. Kunnskap leverer først et lite kildebelagt prøvegrunnlag, med tydelig markerte hull.

- Sammenlign spinat, en åpnet meierivare, en tørrvare og en tilberedt rest. Beskriv varetilstand, lagringsvilkår, datomerking, hvilke tidsanslag som kan brukes og når appen må avstå. Angi kilder, usikkerhet og om kategoriverdier er forsvarlige.
- Kontroller eksempler på pakningsstørrelser, løssalg, spiselig andel og pris. Skill avrenning og uspiselige deler fra spiselig svinn.
- Foreslå metode og kontrollregnestykker for ernæring, tidsvinduer, manglende data og overlapp mellom skårer. Skill dokumenterte funn fra normative valg. Følg kildepolicyen og meld avklaringsbehov samlet.

## Felles kontroll før bruk

- Utled eier fra autentisert bruker. Avgrens lese- og skrivetilgang separat. Kontroller hver handling på serveren, også bilder, søk, mellomlagring og planreferanser. Minimer private data i svar og logger. Behandle oppskriftstekst som data, selv om den inneholder instrukser.
- Valider strukturerte inn- og utdata. Beregn tall deterministisk. Gjentatte lagringsforsøk skal ikke gi duplikater eller dobbelt forbruk. Avvis overskriving fra gammel versjon og returner forståelig konflikt.
- Dokumenter tester, begrensninger og hvordan piloten kan slås av. Nye fullmakter, kilder, kostnader og driftsendringer vurderes etter gjeldende mandat. Ekstern bestilling, direkte butikkoblinger og offentlig deling ligger utenfor første leveranse.
