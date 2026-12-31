# Et bedre porsjonssystem: utredning og plan

**Versjon 1.0 · 31. desember 2026 · Etisk mat Dev og Etisk mat Kunnskap · Status: vedtatt av Peder 31.12.2026 (beslutning 1, 2, 4 og 5). Innføres steg for steg etter [planen](#10-plan-for-innføring).**

Tallene i utredningen er fra før innføringen. Steg 1 er levert. Beslutning 3 legges frem når agentflyten er klar (steg 3).

| Dokument | Innhold |
|---|---|
| Denne siden | Konklusjon, vurdering av modellene, forslag til løsning, plan og beslutninger |
| [Kartlegging](kartlegging.md) | Hvordan porsjoner brukes i appen i dag (Dev) |
| [Funn i oppskriftene](revisjon-funn.md) og [tabell over alle rettene](revisjon.md) | Gjennomgangen av de 38 rettene (Kunnskap) |
| [Faglig grunnlag](faggrunnlag.md) | Kilder, referanser og beslutningsregler (Kunnskap) |
| [Simulering](simulering.md) | Fem modeller på alle rettene, med følsomhet og oppdiktede eksempler |
| [Faglig vurdering av modellene](modellvurdering.md) | Kunnskaps syn på resultatet |

Påstandene er merket der det betyr noe: **[F]** dokumentert funn, **[V]** faglig vurdering, **[A]** antakelse, **[R]** anbefaling.

## 1. Konklusjon

**Problemet er ikke at kildene er lest feil. Det er at «porsjon» betyr forskjellige ting i kildene, og at appen bruker tallet som om det var sammenlignbart.** [F]

- Alle 38 porsjonstall stemmer med kilden eller er kontrollerte anslag. [F]
- 12 retter har en mengde som bør rettes, men det gjør ikke forskjellene mindre: Middagene går fra 157 til 1309 kcal før og fra 157 til 1296 etter. [F]
- Mange «små» middager er hoveddelen av et måltid. Kylling i folie har 284 kcal, men ca. 465 med risen kilden foreslår. [F/V]

**Anbefaling: modell E, kombinert.** [R] Appen får sin egen **standardporsjon**, et helt antall voksenporsjoner som hele oppskriften gir. Kildens tall er utgangspunktet
og endres bare når energi eller vekt er urimelig for den typen rett. Kildens opplysning bevares og vises.

| | I dag | Med anbefalingen |
|---|---:|---:|
| Hovedretter til middag, laveste og høyeste energi | 157–1309 kcal | 238–713 kcal |
| Samme middager med vanlig tilbehør | 157–1334 kcal | 314–738 kcal |
| Retter som får nytt porsjonstall | – | 10 av 38 |
| Retter kontrollen reagerer på | 11 av 38 | 4 av 38, alle begrunnet |
| Største endring i helse- og etikkskår på grunn av porsjonene | – | 0,8 og 0,3 poeng |

**Mengdene i oppskriften endres ikke.** Bare hvor mange den er beregnet på.

## 2. Før og etter

kcal og kroner er per porsjon. «Etter» er med rettede mengder. Alle rettene står i [simuleringen](simulering.md#hver-rett).

| Rett | Porsjoner | kcal | Kroner | Hva som skjer |
|---|---:|---:|---:|---|
| Spagetti med laks | 2 → **4** | 1309 → 648 | 79 → 39 | Kilden regner 125 g tørr pasta og 1,25 dl fløte per person |
| Ris med tofu | 1 → **2** | 1216 → 565 | 53 → 26 | Kilden regner den som én hovedrett eller to tilbehør |
| Lasagne | 4 → **5** | 891 → 713 | 62 → 50 | Peders egen oppskrift. Han har oppgitt 4, og det bevares som kildens tall |
| Koshary | 7 → **5** | 309 → 439 | 7 → 10 | |
| Ris med svarte bønner | 4 → **2** | 157 → 314 | 8 → 17 | 410 g mat. Vannrik, så den når ikke 600 kcal |
| Amerikanske pannekaker | 3 → **2** | 222 → 333 | 4 → 6 | |
| Arme riddere | 3 → **2** | 167 → 251 | 7 → 10 | Kildens «porsjon» er én brødskive |
| Gresk salat | 2 → **4** | 634 → 317 | 59 → 30 | Tilbehør, og tallet var vårt eget anslag |
| Guacamole, tzatziki | 6 → **8**, 4 → **6** | 254 → 190, 142 → 90 | 16 → 12, 27 → 12 | Tilbehør, også våre egne anslag |
| Rød linsesuppe | 4 | 238 | 7 | Uendret. 450 g suppe. Merkes: trenger brød (ca. 430 kcal i alt) |
| Kylling i folie | 4 | 284 | 56 | Uendret. Én filet per person. Merkes: trenger ris (ca. 465 kcal i alt) |

**Middag til fire:** I dag gir appen dobbel oppskrift av spagettien, med 5 dl fløte og 500 g laks. Etterpå gir den oppskriften slik den står, med 2,5 dl fløte og
250 g laks. For risen med svarte bønner er det omvendt: I dag får fire personer 157 kcal hver, etterpå dobbel mengde.

## 3. Feil og usikkerhet i dataene

**Dokumenterte feil** [F]: 12 mengder i 12 retter. Listen med kilde står i [funnene](revisjon-funn.md#foreslåtte-rettelser-av-mengder). De som betyr mest, er poteten i fiskegryten
(200 → 738 g), agurken i tzatzikien (650 → 316 g) og risen i tofuretten (120 → 95 g).

**Seks av de 12 rettelsene krever Peders ja** (beslutning 5), fordi de bygger på vekter fra amerikanske USDA, som bare er godkjent for næring hos oss: liten løk i spagetti med laks, karrigryte og timatim fitfit,
potet i fiskegryten, tomat i pico de gallo og agurk i tzatziki. De seks andre kan gjøres uten. Ris, kikerter og makaroni bygger på Matvaretabellen og FAO/INFOODS, som er godkjent for tetthet. Gulrot i to retter og poteten
i potetmosen bygger på Matvaretabellens spiselige andel, som alt brukes på mengder ([ADR 20261228-7bss](../../adr/20261228-7bss-vekt-oppgitt-med-bein-regnes-om-til-det-som-spises.md)). **De nye porsjonstallene
holder også uten USDA, bortsett fra tzatzikien.** Med dagens 650 g agurk bør den få 8 porsjoner, ikke 6. [F/V]

**To årsaker vil gi nye feil hvis de ikke rettes** [F]:

1. Matvaretabellen har bare én vekt for løk og agurk, så «small» får vekten til en vanlig.
2. Ris til servering er regnet med i tre gryter, men ikke i kylling i folie, selv om kilden foreslår ris i alle fire. Regelen må være lik.

**Åpent metodefunn** [V]: Hvilken stykkvekt gjelder når en amerikansk kilde bare sier «3 potatoes»? En middels potet er 55 g hos Matvaretabellen og 213 g hos amerikanske USDA. Kilden er lest riktig, så dette er
et valg og ikke en feil. Det bør avgjøres én gang for alle oppskrifter. Med USDAs vekter ville karrigryten gått fra 437 til 512 kcal, men ingen porsjonstall endres.

**Usikkert** [V]: Ferdig vekt er et grovt anslag, særlig for gryter og supper. For 16 retter er noe i kilden for uklart til å konkludere, blant annet oljen som blir igjen i pannen.
Norkost 3-artikkelen, det danske porsjonsheftet (DTU) og Public Health England er bare sett i søkeutdrag, fordi sidene var sperret. Ingen av tallene våre hviler på dem alene.

## 4. Faglig grunnlag

Arbeidshypotesene for frokost, lunsj og middag holder. [V] To endringer: øvre grense for mellommåltid er 350, og kveldsmat har fått egne tall.

| Måltid | Referanse | Kontrollintervall |
|---|---:|---:|
| Frokost | 400 kcal | 250–550 |
| Lunsj | 500 kcal | 350–700 |
| Middag | 600 kcal | 400–800 |
| Kveldsmat | 250 kcal | 150–450 |
| Mellommåltid | 200 kcal | 100–350 |

- **600 kcal til middag er et valg, ikke et målt tall,** og det ligger i nedre del av det kildene spenner over: 344–588 for 15 tallerkener Kunnskap har satt sammen av Matvaretabellens
  porsjoner, 675 for 30 % av appens dagsreferanse, og ca. 890 for middagen folk oppga i Norkost 3. Det siste er med drikke og dessert, og er regnet ut fra et søkeutdrag.
- Vi legger oss lavt fordi en oppskrift sjelden er alt i måltidet, og fordi større porsjoner gir mer svinn.
- I de 15 tallerkenene står hoveddelen for rundt 55 % av energien (45–72 %).
- Et helt måltid på minst 450 g godtas ned til 85 % av nedre energigrense (340 kcal til middag). Ellers ville mat med mye grønnsaker gitt unødige varsler.
- Vekten kontrolleres mot vanlig porsjon for typen rett, for eksempel suppe 350 g, gryte 300 g og omelett 125 g, fra Matvaretabellen.
- Tallene er **sammenligningsgrunnlag for voksne, ikke kostråd**. Utenfor intervallet betyr «se på den», aldri «rett den».

Hva som er målt, anbefalt, vanlig praksis og vårt eget valg, er merket tall for tall i [faggrunnlaget](faggrunnlag.md).

## 5. Vurdering av modellene

| | A. Dagens | B. Bare feilretting | C. Lik energi | D. Energiintervall | **E. Kombinert** |
|---|---|---|---|---|---|
| Middager, høyest delt på lavest (kcal) | 8,3 | 8,3 | 1,4 | 1,8 | **3,0** |
| Med vanlig tilbehør | 8,5 | 8,4 | 1,7 | 1,9 | **2,4** |
| Nytt porsjonstall | – | 0 | 34 av 38 | 15 av 38 | **10 av 38** |
| Utenfor kontrollen | 11 | 11 | 23 | 9 | **4** |
| Dyreste middag per porsjon | 79 kr | 79 kr | 146 kr | 146 kr | **79 kr** |
| Annet antall ved ±10 % feil i energien | – | – | 19 av 38 | ikke målt | **6 av 38** (regelen alene) |
| Vannrike retter | Urørt | Urørt | Grønnsaksuppe på rundt 2 kg | Noen for store | Beholder normal tallerken |
| Fisk og kjøtt uten tilbehør | Ser små ut | Ser små ut | For store | For store | Vurderes som hoveddel |
| Kildens hensikt | Bevart | Bevart | Tapt | Delvis | Bevart når den er rimelig |
| Arbeid per ny rett | Ingen | Ingen | Ingen | Middels | Helt måltid, tilbehør, type rett og én setning |

- **C frarådes.** Den ser ryddigst ut fordi den måles på det samme tallet den er laget for å treffe. Den gjør grønnsaksuppen sju ganger større, og straffer mat med mye vann og grønnsaker.
- **D** er bedre, men gjør lysingen fra to porsjoner til én fordi potetene ikke er regnet med.
- **E** har større spredning enn C og D. Den spredningen er reell: En suppe og en lasagne *er* ulike. Med tilbehør synker den til 2,4.
- **B er ikke et alternativ, men første steg.** Feilene bør rettes uansett.
- **Bare automatikk?** Vi prøvde også regelen i E uten faglig vurdering. Den ga samme tall som Kunnskap i 34 av 38 retter, og et tall de regner som rimelig, i alle. **Det er ikke et uavhengig bevis,** for
  Kunnskap brukte de samme reglene. Ferdig vekt er dessuten så usikker at regelen kunne gitt et annet antall for 13 retter. Koden bør derfor foreslå og en agent avgjøre.

**Overtilpasning:** 38 retter er lite, og grensene er satt med kjennskap til rettene. [V] Regelen for vannrik mat kom til etter første simulering, og tar bort varselet på to av dem. Den ekte prøven er de neste ti nye oppskriftene, som Kunnskap vurderer før de ser forslaget fra koden.
Åtte oppdiktede retter er også prøvd, tydelig merket i simuleringen.

## 6. Løsningen

### Tre porsjonsbegreper

| | Hva | Lagres |
|---|---|---|
| **Kildeporsjon** | Det kilden sier, med ordlyd. Personer, intervall og enheter («12 pannekaker») hver for seg | Ja, endres aldri |
| **Standardporsjon** | Hvor mange voksenporsjoner hele oppskriften gir i appen | Ja, ett helt tall med begrunnelse |
| **Personlig porsjon** | Standardporsjonen tilpasset brukerens eget kcal-mål | Bare målet |

Et helt tall er nok. Når øvre grense er minst dobbelt så høy som nedre, finnes det alltid et helt antall som gir riktig energi, så lenge oppskriften rekker til én person. (Kontrollert med test. Frokost, lunsj, middag, kveldsmat og
mellommåltid oppfyller kravet.)

### Datamodell

| Felt på oppskriften | Endring |
|---|---|
| `servings` | Beholdes, men betyr nå standardporsjoner. All deling, pris, næring og skalering virker videre uten endring |
| `portions.source` | Nytt: kildens ordlyd, antall eller intervall, og enheter. Erstatter `servingsRange` og `servingsNotInSource` |
| `portions.review` | Nytt: begrunnelse, sikkerhet, anslått ferdig vekt, typen rett den er veid mot (en rad i vekttabellen), godtatte avvik og versjonen av referansene. Erstatter `servingsEstimateApproved` |
| `portions.completeFor` | Nytt, bare på hovedretter: måltidene retten er et helt måltid til alene, for eksempel lunsj, men ikke middag |
| `portions.servedWith` | Nytt: det retten vanligvis spises med. Matvare, gram per person og om kilden nevner det. Energien regnes ut fra matvaren |

Vi foreslår å la `servings` bytte betydning fremfor å lage et felt ved siden av. [R] Da kan ikke to porsjonstall komme i konflikt, og ingen beregning kan bruke feil felt.
Referansene legges ett sted med versjonsnummer, slik skåringsformlene er.

### Er retten et helt måltid?

Tre ting må vurderes og lagres: **om hovedretten er et helt måltid** (`completeFor`), **hva den spises med** (`servedWith`) og **hvilken type rett den er veid mot**. Resten kan utledes:

- **Rollen** følger av serveringsrollene vi har. Bare tilbehør er tilbehør, og forrett, dessert og snacks uten hovedrett er noe annet.
- **Hovedmåltidet** er det av rettens måltider som har høyest referanse. Det stemte for alle hovedrettene. Agenten kan velge et annet med begrunnelse.

For `completeFor` gjelder:

- Det handler om hvordan retten serveres, **ikke om den er næringsrik**. Protein og grønnsaker regnes ut for seg.
- Kcal per porsjon brukes ikke i vurderingen. Ellers går den i ring, for porsjonen bestemmes etterpå.
- Feltet erstatter «helt måltid alene» i [menyplanen](../maltidsplanlegging-teknisk.md). De 16 gamle vurderingene må gjøres på nytt, fordi de blandet inn næringskvalitet.

### Regelen for standardporsjonen

1. Rett feil i mengdene først.
2. Finn hovedmåltidet og om retten er et helt måltid.
3. **Behold kildens antall når energi og vekt er innenfor.** Ikke flytt noe bare for å komme nærmere midten.
4. Ellers: nærmeste hele antall som er innenfor begge. Er tallet appens eget anslag, er det ikke noe kildetall å bevare. Da velges et antall som passer med hele enheter og ligger godt innenfor. Det gjelder
   gresk salat, guacamole og tzatziki.
5. Finnes det ikke, går de øvre grensene foran. En suppe får være energifattig, og en energitett rett får være liten. Avviket begrunnes.

Tillegg til regelen:

- Tilbehør og forretter vurderes bare på vekt.
- Tilbehøret trekkes fra måltidets energi bare når alt det mettende (ris, poteter, brød) er med, enten i retten eller som tilbehør. Ellers brukes hoveddelens vanlige andel, 45–70 %.
- Et helt måltid på minst 450 g godtas ned til 85 % av nedre energigrense.
- Er under 90 % av energien i retten kjent, settes ingen ny standardporsjon.

### Personlig kcal-mål

I dag gjelder målet hver rett alene. Med 600 kcal blir salsaen skalert rundt 43 ganger, og frikadellene blir 600 kcal kjøttkaker før potetene. [F] Vi foreslår at **målet gjelder måltidet** [R]:

| Retten er | Skalering | Eksempel med mål 600 |
|---|---|---|
| Et helt måltid | Til målet, som i dag | Auberginepanne 347 kcal: ×1,73 |
| Hoveddel med kjent tilbehør | Rett og tilbehør likt, så summen treffer | Frikadeller 378 + 170 kcal: ×1,09 |
| Tilbehør, eller tilbehøret er ukjent | Målet delt på referansen for måltidet | Salsa: ×1 |

Skaleringen for tilbehør går da fra 1,6–55 ganger til 1. Skulle en rett bli urimelig stor, stopper den ved et tak på vekten, og appen viser den faktiske energien.
Kunnskap fastsetter taket når dette bygges.

### Avrunding, innkjøp og rester

Ingen endring i motoren for [praktiske mengder](../../product/praktiske-mengder.md). Den regner alltid fra originalmengdene og runder én gang, så feil hoper seg ikke opp. I simuleringen var 4 av 312 mengder utenfor
toleransen for fire personer, mot 2 med dagens porsjonstall, og hele retten avvek 1,7 % i vekt, mot 1,8 %. Begge er regnet med rettede mengder. For én person kjøper man fortsatt mye mer enn man bruker. Det
skyldes pakkene i butikken og må løses av menymotoren, ikke av porsjonene.

## 7. Hva brukeren merker

- Brukeren velger fortsatt bare **oppskrift og antall personer**. Ingen nye innstillinger.
- Oppskriften åpner med appens antall og de samme mengdene som før.
- Under antallet står en kort linje bare når tallene er ulike: «Kilden oppgir 2 porsjoner». Merket «anslått» beholdes når kilden ikke oppgir noe.
- Hovedretter som trenger noe ved siden av, får en kort linje: «Passer med ris eller brød». Den trengs for at et lavt kcal-tall skal bli forstått.

## 8. Konsekvenser for andre funksjoner

| Funksjon | Konsekvens |
|---|---|
| Pris og næring per porsjon | Blir sammenlignbare. Beregningen er den samme |
| «Mest for pengene» | Parameterne er urørt. Rekkefølgen er nesten lik (samsvar 0,99). Spagettien går fra plass 36 til 31. Salsa og pico de gallo ligger fortsatt øverst når alt sorteres sammen, fordi en dip er billig per porsjon |
| Helse og etikk | Høyst 0,8 og 0,3 poeng av porsjonene. Miljø og dyrevelferd endres ikke. Feilrettingene kommer i tillegg |
| [#1024](https://github.com/peohol/etisk-mat/issues/1024) | Skyldes ikke porsjonene. Halvt eller dobbelt porsjonstall flytter søtpotetfries høyst 0,2 og bananbrød høyst 0,6 poeng i helse |
| Kalender og handleliste | «4 porsjoner» i en framtidig plan gir ny mengde for de ti rettene. Mat som er laget, endres ikke |
| Brukerens KI-agent (MCP) | Får kildens tall, hele måltider og et kcal-mål som virker likt i alle verktøy |
| Menymotoren | «Fire personer» blir riktig mengde mat, komponenter kan skaleres likt, og hver del telles én gang. Uten dette ville motoren valgt billige «middager» på 157 kcal |

**Særskilt om sammenligning:** Blant alle 38 retter er forskjellen 55 ganger selv med modell E, fordi salsa og lasagne ikke skal være like store. Pris og energi bør derfor bare sammenlignes
mellom retter med samme rolle og måltid. Forsiden viser alt bare hovedretter i «Mest for pengene». Menymotoren må sammenligne hele måltider, med tilbehøret medregnet.

## 9. Permanent kvalitetssikring

| | Hva | Hvem avgjør |
|---|---|---|
| **Stopper publisering** | Porsjonstall mangler eller har ikke grunnlag. Enheter er brukt som personer uten vurdering. Kjent datafeil er åpen. Hovedrett mangler `completeFor`, eller `servedWith` når den ikke er et helt måltid. Avvik uten begrunnelse | Koden |
| **Gir en vurdering** | Energi eller vekt utenfor intervallet. En enkelt råvare over ca. 1,5 ganger vanlig porsjon. Gram som er likt milliliter. Tørr vare regnet som kokt, eller omvendt. Skrelt vare uten spiselig andel. Under 90 % av energien kjent. Stykkvekt fra et annet land enn kilden | Agent, én setning |
| **Trenger to agenter** | Mer enn én porsjon endring, unntak, eller nytt hovedmåltid | Agent og kontrollør |
| **Går til Peder** | Referanser, intervaller eller selve regelen | Peder |

- Kontrollen er én funksjon som brukes ved registrering, i agentkøen, i admin og før publisering.
- Et avvik godtas ved navn («lite energi»). Kommer et *nytt* avvik senere, åpnes saken på nytt. Det samme avviket gir ikke ny sak.
- Når næring, vekt eller mengder endres, regnes alle berørte retter om. Sak lages bare når en grense krysses eller energien endres mer enn 15 %.
- **Skala:** Kontrollen reagerte på 11 av 38 gamle retter. Resten trenger bare de tre opplysningene og én setning. Ved mange like unntak suppleres tabellen over retttyper, ikke unntakslisten.
- Instruksene til kunnskapsagentene får regelen, tre eksempler og beskjed om at kildens tall står ved tvil.

## 10. Plan for innføring

Hvert steg er en egen leveranse som kan stå alene. Rekkefølgen følger av at data som bare ny kode forstår, må komme etter koden.

| Steg | Innhold | Ansvar | Synlig? | Kan angres |
|---|---|---|---|---|
| 1. Rett feilene | De seks mengdene som bygger på godkjente vektkilder, og de seks andre når beslutning 5 er tatt. Valg av stykkvekt for utenlandske kilder, vekt for små løk og agurker, og samme regel for ris til servering | Kunnskap, Dev | Litt, i 12 retter | Ja |
| 2. Grunnmur | Nye felt, referansene med versjon, kontrollen og lagring av kildens ordlyd. Gamle felt beholdes. Kontrollen melder bare fra | Dev | Nei | Ja |
| 3. Standardporsjoner | Agentflyt for å foreslå og kontrollere. De 38 vurderingene inn, sammen med linjen «Kilden oppgir …» og ny fasit | Dev, Kunnskap | **Ja, ti retter** | Ja, kildens tall er bevart |
| 4. Kcal-målet gjelder måltidet | Én felles skaleringsfunksjon for oppskrift, matlaging, oversikt, kalender, handleliste og MCP | Dev | Ja, for dem som har satt et mål | Ja |
| 5. Stram inn | Kontrollen stopper publisering. Gamle felt fjernes | Dev | Nei | Ja, til feltene er fjernet |
| 6. Menymotoren | Bruker `completeFor`, `servedWith`, komponenter og hele måltider. Egen bestilling | Begge | – | – |

**Etter steg 1 og 3** må Peder gjøre de nye versjonene synlige, med én knapp i admin som tar alle samlet. Til da viser nettstedet de gamle. For de ti rettene med nytt antall skjer det i samme runde som koden er ute.

**Ved steg 3** sjekkes framtidige planer i kalenderen. Planer med de ti rettene beholder antall personer, og brukeren ser forskjellen på handlelista på samme måte som ved andre endringer.
Handlelister som er delvis handlet, viser bare det som mangler.

## 11. Testing og når det er godt nok

Risikoen er høyest i steg 3, der tall på nettstedet endres. Derfor full kontroll der, og målrettede tester ellers.

| Steg | Godt nok når |
|---|---|
| 1 | Hver rettet mengde stemmer med kilden, regnet uavhengig. Ingen andre retter er endret |
| 2 | Ingen tall på nettstedet er endret. Kontrollen gir de samme avvikene som simuleringen. Håndregnede eksempler for hver grense og for manglende data |
| 3 | De ti rettene har tallene i denne utredningen. Mengdene ved oppskriftens eget antall er like før og etter. Energi × porsjoner er uendret, bortsett fra tilbehør per person. De 28 andre er like. Kildens tall vises |
| 4 | Samme rett, antall og mål gir samme mengde på alle seks steder. Et mål på 600 gir 600 kcal for et helt måltid, og salsa skaleres ikke. Uten mål er alt som før |
| 5 | En oppskrift uten vurdering kan ikke publiseres, verken fra admin, agentkøen eller kjøringen |
| Etter ti nye retter | Kodens forslag ligger innenfor Kunnskaps spenn for minst åtte. Ellers revurderes referansene |

## 12. Beslutninger for Peder

Vi anbefaler ja til alle fem. Punkt 1, 2 og 4 trengs før byggingen starter. Punkt 3 gjelder nye oppskrifter og kan vente til agentflyten er bygget (steg 3). De ti rettene her dekkes av punkt 1. Punkt 5
gjelder bare rettelser av mengder og holder ikke igjen resten.

1. **Retningen (modell E).** Appen bruker sin egen standardporsjon, og kildens tall bevares og vises. *Alternativet er å beholde kildens tall og bare rette feil. Da består forskjellene.*
2. **Referansene og regelen** i del 4 og 6 blir vedtatt metode, med versjonsnummer. 600 kcal til middag er et valg i nedre del av spennet i kildene. *Valget av referanse betyr lite, men grensene betyr noe: Med 650 og uendrede grenser endres ingen forslag. Flyttes grensene i
   samme forhold (433–867), endres 2 av 38, og med 450–850 endres 4.*
3. **Agentene får sette et annet porsjonstall enn kilden** når regelen tilsier det, med kontroll av en annen agent ved større endringer. I dag er det sperret.
4. **Kcal-målet gjelder måltidet**, ikke hver rett.
5. **USDAs vekter kan brukes som reserve** for vekt per stykk og volummål når Matvaretabellen mangler den. I dag er kilden bare godkjent for næring. Kan godkjennes bare for de seks rettelsene, eller fra nå av. *Ved nei
   beholdes dagens seks mengder, og rettene merkes som usikre. Porsjonstallene er de samme, bortsett fra at tzatzikien får 8 og ikke 6.*

Alt annet i planen kan avgjøres av Dev og Kunnskap underveis.

## 13. Begrensninger

- Ferdig vekt er anslått, ikke veid. 20 % feil ville endret forslaget for 13 av 38 retter.
- Grensene er satt med kjennskap til de samme 38 rettene som de er prøvd på.
- Norkost 3-artikkelen, DTU og Public Health England er bare sett i søkeutdrag.
- De fleste rettene er fra samme kilde (Wikibooks). Andre kilder kan ha andre vaner.
- Referansene gjelder voksne. Barneporsjoner er ikke vurdert.
- Prisen på tilbehør som ikke står i oppskriften, er ikke regnet med. En hoveddel ser derfor billigere ut enn et helt måltid til menymotoren regner med tilbehøret.
- Ingenting er prøvd med ekte brukere.

## Kjøre simuleringen på nytt

```
pnpm porsjoner:utred uttrekk    # tall fra appen (uttrekk.generated.json)
pnpm porsjoner:utred sjekk      # kontrollerer vurdering.json
pnpm porsjoner:utred simuler    # lager simulering.md og revisjon.md
```

Verktøyet bruker appens egne beregninger og brukes ikke av nettstedet. Formatet på vurderingene står i [format.md](format.md).
