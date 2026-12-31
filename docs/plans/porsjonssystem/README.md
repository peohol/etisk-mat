# Et bedre porsjonssystem: utredning og plan

**Versjon 1.0 · 31. desember 2026 · Etisk mat Dev og Etisk mat Kunnskap · Status: forslag. Ingenting er innført, og ingen data er endret.**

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
- 14 retter har mengder som bør rettes, men det gjør ikke forskjellene mindre: Middagene går fra 157 til 1309 kcal før og fra 157 til 1296 etter. [F]
- Mange «små» middager er hoveddelen av et måltid. Kylling i folie har 284 kcal, men 464 med risen kilden foreslår. [F/V]

**Anbefaling: modell E, kombinert.** [R] Appen får sin egen **standardporsjon**, et helt antall voksenporsjoner som hele oppskriften gir. Kildens tall er utgangspunktet
og endres bare når energi eller vekt er urimelig for den typen rett. Kildens opplysning bevares og vises.

| | I dag | Med anbefalingen |
|---|---:|---:|
| Hovedretter til middag, laveste og høyeste energi | 157–1309 kcal | 238–713 kcal |
| Samme middager med tilbehøret de trenger | 277–1334 kcal | 347–738 kcal |
| Retter som får nytt porsjonstall | – | 10 av 38 |
| Retter kontrollen reagerer på | 12 av 38 | 3 av 38, alle begrunnet |
| Største endring i helse- og etikkskår på grunn av porsjonene | – | 0,8 og 0,3 poeng |

**Mengdene i oppskriften endres ikke.** Bare hvor mange den er beregnet på.

## 2. Før og etter

kcal og kroner er per porsjon. «Etter» er med rettede mengder. Alle rettene står i [simuleringen](simulering.md#hver-rett).

| Rett | Porsjoner | kcal | Kroner | Hva som skjer |
|---|---:|---:|---:|---|
| Spagetti med laks | 2 → **4** | 1309 → 648 | 79 → 39 | Kilden regner 125 g tørr pasta og 1,25 dl fløte per person |
| Ris med tofu | 1 → **2** | 1216 → 561 | 53 → 26 | Kilden regner den som én hovedrett eller to tilbehør |
| Lasagne | 4 → **5** | 891 → 713 | 62 → 50 | |
| Koshary | 7 → **5** | 309 → 460 | 7 → 11 | |
| Ris med svarte bønner | 4 → **2** | 157 → 314 | 8 → 17 | 410 g mat. Vannrik, så den når ikke 600 kcal |
| Amerikanske pannekaker | 3 → **2** | 222 → 333 | 4 → 6 | |
| Arme riddere | 3 → **2** | 167 → 251 | 7 → 10 | Kildens «porsjon» er én brødskive |
| Gresk salat | 2 → **4** | 634 → 317 | 59 → 30 | Tilbehør, og tallet var vårt eget anslag |
| Guacamole, tzatziki | 6 → **8**, 4 → **6** | 254 → 190, 142 → 90 | 16 → 12, 27 → 12 | Tilbehør, også våre egne anslag |
| Rød linsesuppe | 4 | 238 | 7 | Uendret. 450 g suppe. Merkes: trenger brød (430 kcal i alt) |
| Kylling i folie | 4 | 284 | 56 | Uendret. Én filet per person. Merkes: trenger ris (464 kcal i alt) |

**Middag til fire:** I dag gir appen dobbel oppskrift av spagettien, med 5 dl fløte og 500 g laks. Etterpå gir den oppskriften slik den står, med 2,5 dl fløte og
250 g laks. For risen med svarte bønner er det omvendt: I dag får fire personer 157 kcal hver, etterpå dobbel mengde.

## 3. Feil og usikkerhet i dataene

**Dokumenterte feil** [F]: 16 mengder i 14 retter. Listen med kilde står i [funnene](revisjon-funn.md#foreslåtte-rettelser-av-mengder). De som betyr mest, er poteten i fiskegryten
(200 → 600 g) og karrigryten (165 → 639 g), osten i omeletten (25 → 70 g) og agurken i tzatzikien (650 → 316 g).

**Tre årsaker vil gi nye feil hvis de ikke rettes** [F]:

1. Norske stykkvekter brukes på utenlandske oppskrifter. En middels potet er 55 g hos Matvaretabellen og 213 g hos amerikanske USDA.
2. Matvaretabellen har bare én vekt for løk og agurk, så «small» får vekten til en vanlig.
3. Ris til servering er regnet med i tre gryter, men ikke i kylling i folie, selv om kilden foreslår ris i alle fire. Regelen må være lik.

**Usikkert** [V]: Ferdig vekt er et grovt anslag, særlig for gryter og supper. For 11 retter er noe i kilden for uklart til å konkludere, blant annet oljen som blir igjen i pannen.
Flere kilder til faggrunnlaget er bare sett i søkeutdrag. Ingen av tallene våre hviler på dem alene.

## 4. Faglig grunnlag

Arbeidshypotesene for frokost, lunsj og middag holder. [V] To endringer: øvre grense for mellommåltid er 350, og kveldsmat har fått egne tall.

| Måltid | Referanse | Kontrollintervall |
|---|---:|---:|
| Frokost | 400 kcal | 250–550 |
| Lunsj | 500 kcal | 350–700 |
| Middag | 600 kcal | 400–800 |
| Kveldsmat | 250 kcal | 150–450 |
| Mellommåltid | 200 kcal | 100–350 |

- 600 kcal ligger mellom vanlige norske middagstallerkener (350–590) og 30 % av dagsreferansen i appen (675).
- Hoveddelen står for rundt 55 % av energien i en vanlig middag (45–70 %).
- Vekten kontrolleres mot vanlig porsjon for typen rett, for eksempel suppe 350 g, gryte 300 g og omelett 125 g, fra Matvaretabellen.
- Tallene er **sammenligningsgrunnlag for voksne, ikke kostråd**. Utenfor intervallet betyr «se på den», aldri «rett den».

Hva som er målt, anbefalt, vanlig praksis og vårt eget valg, er merket tall for tall i [faggrunnlaget](faggrunnlag.md).

## 5. Vurdering av modellene

| | A. Dagens | B. Bare feilretting | C. Lik energi | D. Energiintervall | **E. Kombinert** |
|---|---|---|---|---|---|
| Middager, høyest delt på lavest (kcal) | 8,3 | 8,3 | 1,4 | 1,8 | **3,0** |
| Med nødvendig tilbehør | 4,8 | 4,8 | 1,7 | 1,9 | **2,1** |
| Nytt porsjonstall | – | 0 | 34 av 38 | 15 av 38 | **10 av 38** |
| Utenfor kontrollen | 12 | 12 | 22 | 9 | **3** |
| Dyreste middag per porsjon | 79 kr | 79 kr | 146 kr | 146 kr | **79 kr** |
| Annet antall ved ±10 % feil i energien | – | – | 19 av 38 | ikke målt | **6 av 38** (regelen alene) |
| Vannrike retter | Urørt | Urørt | 474 kcal grønnsaksuppe, over 2 kg | Noen for store | Beholder normal tallerken |
| Fisk og kjøtt uten tilbehør | Ser små ut | Ser små ut | For store | For store | Vurderes som hoveddel |
| Kildens hensikt | Bevart | Bevart | Tapt | Delvis | Bevart når den er rimelig |
| Arbeid per ny rett | Ingen | Ingen | Ingen | Middels | Ett felt og én setning |

- **C frarådes.** Den ser ryddigst ut fordi den måles på det samme tallet den er laget for å treffe. Den gjør grønnsaksuppen ti ganger større, og straffer mat med mye vann og grønnsaker.
- **D** er bedre, men gjør lysingen fra to porsjoner til én fordi potetene ikke er regnet med.
- **E** har større spredning enn C og D. Den spredningen er reell: En suppe og en lasagne *er* ulike. Med tilbehør er forskjellen nesten borte.
- **B er ikke et alternativ, men første steg.** Feilene bør rettes uansett.
- **Bare automatikk?** Vi prøvde også regelen i E uten faglig vurdering. Den ga samme tall som Kunnskap i 34 av 38 retter, og et tall de regner som rimelig, i alle. **Det er ikke et uavhengig bevis,** for
  Kunnskap brukte de samme reglene. Ferdig vekt er dessuten så usikker at regelen kunne gitt et annet antall for 9 retter. Koden bør derfor foreslå og en agent avgjøre.

**Overtilpasning:** 38 retter er lite, og noen grenser er satt av folk som kjente rettene. [V] Den ekte prøven er de neste ti nye oppskriftene, som Kunnskap vurderer før de ser forslaget fra koden.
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
| `sourceServings` | Nytt: kildens ordlyd, antall eller intervall, og enheter. Erstatter `servingsRange` og `servingsNotInSource` |
| `portionReview` | Nytt: begrunnelse, sikkerhet, anslått ferdig vekt, godtatte avvik og versjonen av referansene. Erstatter `servingsEstimateApproved` |
| `completeFor` | Nytt, bare på hovedretter: måltidene retten er et helt måltid til alene, for eksempel lunsj, men ikke middag |

Vi foreslår å la `servings` bytte betydning fremfor å lage et felt ved siden av. [R] Da kan ikke to porsjonstall komme i konflikt, og ingen beregning kan bruke feil felt.
Referansene legges ett sted med versjonsnummer, slik skåringsformlene er.

### Er retten et helt måltid?

`completeFor` er **det eneste nye fagfeltet**. Resten følger av serveringsrollene vi har: bare tilbehør er tilbehør, og forrett, dessert og snacks uten hovedrett er noe annet.

- Det handler om hvordan retten serveres, **ikke om den er næringsrik**. Protein og grønnsaker regnes ut for seg.
- Kcal per porsjon brukes ikke i vurderingen. Ellers går den i ring, for porsjonen bestemmes etterpå.
- Feltet erstatter «helt måltid alene» i [menyplanen](../maltidsplanlegging-teknisk.md). De 16 gamle vurderingene må gjøres på nytt, fordi de blandet inn næringskvalitet.

### Regelen for standardporsjonen

1. Rett feil i mengdene først.
2. Finn hovedmåltidet og om retten er et helt måltid.
3. **Behold kildens antall når energi og vekt er innenfor.** Ikke flytt noe bare for å komme nærmere midten.
4. Ellers: nærmeste hele antall som er innenfor begge.
5. Finnes det ikke, går de øvre grensene foran. En suppe får være energifattig, og en energitett rett får være liten. Avviket begrunnes.

Tilbehør og forretter vurderes bare på vekt.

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
toleransen for fire personer, mot 2 i dag, og hele retten avvek 1,7 % i vekt, mot 1,8 %. For én person kjøper man fortsatt mye mer enn man bruker. Det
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
| **Stopper publisering** | Porsjonstall mangler eller har ikke grunnlag. Enheter er brukt som personer uten vurdering. Kjent datafeil er åpen. Hovedrett mangler `completeFor`. Avvik uten begrunnelse | Koden |
| **Gir en vurdering** | Energi eller vekt utenfor intervallet. En enkelt råvare over ca. 1,5 ganger vanlig porsjon. Stykkvekt fra et annet land enn kilden | Agent, én setning |
| **Trenger to agenter** | Mer enn én porsjon endring, unntak, eller nytt hovedmåltid | Agent og kontrollør |
| **Går til Peder** | Referanser, intervaller eller selve regelen | Peder |

- Kontrollen er én funksjon som brukes ved registrering, i agentkøen, i admin og før publisering.
- Et avvik godtas ved navn («lite energi»). Kommer et *nytt* avvik senere, åpnes saken på nytt. Det samme avviket gir ikke ny sak.
- Når næring, vekt eller mengder endres, regnes alle berørte retter om. Sak lages bare når en grense krysses eller energien endres mer enn 15 %.
- **Skala:** Kontrollen reagerte på 12 av 38 gamle retter. Resten trenger bare ett felt og én setning. Ved mange like unntak suppleres tabellen over retttyper, ikke unntakslisten.
- Instruksene til kunnskapsagentene får regelen, tre eksempler og beskjed om at kildens tall står ved tvil.

## 10. Plan for innføring

Hvert steg er en egen leveranse som kan stå alene. Rekkefølgen følger av at data som bare ny kode forstår, må komme etter koden.

| Steg | Innhold | Ansvar | Synlig? | Kan angres |
|---|---|---|---|---|
| 1. Rett feilene | De 16 mengdene, og stykkvekter som følger landet kilden kommer fra, og samme regel for ris til servering | Kunnskap, Dev | Litt, i 14 retter | Ja |
| 2. Grunnmur | Nye felt, referansene med versjon, kontrollen og lagring av kildens ordlyd. Gamle felt beholdes. Kontrollen melder bare fra | Dev | Nei | Ja |
| 3. Standardporsjoner | Agentflyt for å foreslå og kontrollere. De 38 vurderingene inn, sammen med linjen «Kilden oppgir …» og ny fasit | Dev, Kunnskap | **Ja, ti retter** | Ja, kildens tall er bevart |
| 4. Kcal-målet gjelder måltidet | Én felles skaleringsfunksjon for oppskrift, matlaging, oversikt, kalender, handleliste og MCP | Dev | Ja, for dem som har satt et mål | Ja |
| 5. Stram inn | Kontrollen stopper publisering. Gamle felt fjernes | Dev | Nei | Ja, til feltene er fjernet |
| 6. Menymotoren | Bruker `completeFor`, komponenter og hele måltider. Egen bestilling | Begge | – | – |

**Ved steg 3** sjekkes framtidige planer i kalenderen. Planer med de ti rettene beholder antall personer, og brukeren ser forskjellen på handlelista på samme måte som ved andre endringer.
Handlelister som er delvis handlet, viser bare det som mangler.

## 11. Testing og når det er godt nok

Risikoen er høyest i steg 3, der tall på nettstedet endres. Derfor full kontroll der, og målrettede tester ellers.

| Steg | Godt nok når |
|---|---|
| 1 | Hver rettet mengde stemmer med kilden, regnet uavhengig. Ingen andre retter er endret |
| 2 | Ingen tall på nettstedet er endret. Kontrollen gir de samme 12 avvikene som simuleringen. Håndregnede eksempler for hver grense og for manglende data |
| 3 | De ti rettene har tallene i denne utredningen. Mengdene ved oppskriftens eget antall er like før og etter. Energi × porsjoner er uendret, bortsett fra tilbehør per person. De 28 andre er like. Kildens tall vises |
| 4 | Samme rett, antall og mål gir samme mengde på alle seks steder. Et mål på 600 gir 600 kcal for et helt måltid, og salsa skaleres ikke. Uten mål er alt som før |
| 5 | En oppskrift uten vurdering kan ikke publiseres, verken fra admin, agentkøen eller kjøringen |
| Etter ti nye retter | Kodens forslag ligger innenfor Kunnskaps spenn for minst åtte. Ellers revurderes referansene |

## 12. Beslutninger for Peder

Vi anbefaler ja til alle fire. De kan besvares samlet.

1. **Retningen (modell E).** Appen bruker sin egen standardporsjon, og kildens tall bevares og vises. *Alternativet er å beholde kildens tall og bare rette feil. Da består forskjellene.*
2. **Referansene og regelen** i del 4 og 6 blir vedtatt metode, med versjonsnummer.
3. **Agentene får sette et annet porsjonstall enn kilden** når regelen tilsier det, med kontroll av en annen agent ved større endringer. I dag er det sperret.
4. **Kcal-målet gjelder måltidet**, ikke hver rett.

Alt annet i planen kan avgjøres av Dev og Kunnskap underveis.

## 13. Begrensninger

- Ferdig vekt er anslått, ikke veid.
- 38 retter, de fleste fra samme kilde (Wikibooks). Andre kilder kan ha andre vaner.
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
