# Kunnskapsgrunnlag for menymotoren

27. desember 2026 · Eies av Etisk mat Kunnskap · **Status 29.12.2026: prøvepartiet på fire og partiet på tolv middager er regnet, kontrollert og målt (del 10 og 11). Resten er ikke bestilt**

Faglig del av [produktplanen](maltidsplanlegging-og-bruker-mcp.md), som Dev eier sammen med den tekniske planen. Samordnet
med Dev i [#835](https://github.com/peohol/etisk-mat/issues/835) og med Devs [tekniske plan](maltidsplanlegging-teknisk.md). Testmenyer: [fasit for menymotoren](../scoring/fasit/menymotor/README.md).

## Kort svar

- **Vi har 3 middager, ikke 21.** Falafel, pasta med spinat og pekannøtter og rød linsesuppe. Ingen av dem har tid. Suppen
  trenger brød for å bli et helt måltid. Motoren kan ikke fylle én uke i dag.
- **Bestill først et prøveparti på 4 middager**, deretter 12 til. Prøvepartiet viser hva en middag faktisk koster å lage
  riktig. Etter 12 til kan de første ukemenyene prøves.
- **Raske hverdagsmiddager blir vanskeligst å finne.** Bare én av de sju kildesidene vi fikk lest, oppgir høyst 30 minutter.
- **40–50 middager er et fornuftig mål**, men partiene bør velges etter hvilke menyer de gjør mulige, ikke etter antall.
- **Kombinasjoner av dagens retter hjelper lite.** De gir noen få middager til. Ferdige retter med enkelt tilbehør gir mer.
- **Det meste av metoden er klar.** Holdbarhet, pakninger og ernæring over tid er utredet og de store valgene vedtatt.
  Tid, vanskelighet, rester og kombinasjoner mangler felt i appen.

## 1. Dagens dekning

Talt 27.12.2026 i databasen og med appens egen utregning. Det finnes 31 oppskrifter i filene. 21 er synlige på nettstedet.

| | Synlige (21) |
|---|---:|
| Har måltid og serveringsrolle | 21 |
| Hovedrett | 6 |
| **Middag og hovedrett** | **3** |
| … som også har samlet tid | 0 |
| Samlet tid | 6 (15 mangler) |
| Aktiv tid | 0 |
| Antall porsjoner fra kilden / godkjent anslag | 8 / 13 |
| Vegansk / vegetarisk | 7 / 14 |
| Med fisk eller kjøtt | 0 |
| Med belgvekster | 2 |
| Matkultur oppgitt | 2 (tilfeldige emneknagger) |
| Alle varer har pris | 7 |

De fleste hull i pris og næring er krydder uten mengde og betyr lite. Kategoriseringen er god. **Problemet er at det mangler
middager, ikke merking.**

| Middager i dag | kcal | Protein | Pris | Tid | Vurdering |
|---|---:|---:|---:|---|---|
| Falafel med pitabrød | ca. 590 | 23 g | ca. 18 kr | mangler, bløtlegges over natten | Helt måltid. Trenger planlegging dagen før |
| Pasta med spinat og pekannøtter | ca. 640 | 21 g | ca. 30 kr | mangler | Helt måltid |
| Rød linsesuppe | ca. 240 | 13 g | ca. 7 kr | mangler | Trenger brød eller lignende |

**Fire til finnes bare i filene:** Rød linsegryte (ca. 240 kcal) er nær bruk, men trenger ris eller brød og strukturerte
steg. Lasagne har seks åpne mengder. Stekt ris har ingen mengder. Krydret tomatsuppe har nesten 1 liter kremfløte på
fire porsjoner og bør ikke regnes som et helt måltid.

### Hva dette betyr for brukerne

| Prøvemeny | Retter som passer i dag | Kan den fylles? |
|---|---:|---|
| A. Barnefamilie: 7 dager, høyst 30 min aktiv tid på hverdager, minst tre vegetariske | 0 med kjent tid | Nei |
| B. Vegansk uke, høyst 30 min totaltid | 0 med kjent tid | Nei |
| C. Vegansk uke uten tidskrav | 2 | Nei |
| D. Rimelig uke, høyst 25 kr per porsjon | 2 | Nei |
| E. Fisk to ganger i uka, én av dem fet | 0 | Nei |
| F. Uke uten gluten | 1, og den trenger tilbehør | Nei |
| G. Uke uten melk | 2 | Nei |
| H. 14 dager uten gjentakelse, rester til lunsj | 3 | Nei |

## 2. Slik utvider vi mest effektivt

1. **Velg retter i klynger som deler nye råvarer.** Én ny ingrediens krever næring, klima, pris, ofte dyrevelferd og en egen
   kontroll. De fire første pilotoppskriftene ga 7 nye ingredienser og 14 oppskriftsoppgaver. Klynger som linser, tomat og ris
   eller laks, potet og brokkoli gjør neste rett billigere og gir samtidig råvarer motoren kan dele mellom retter.
2. **Velg kilder som oppgir porsjoner og tydelige mengder.** Det fjerner de vanligste oppgavene i køen.
3. **Sett alle menyopplysninger i samme gjennomlesning:** kategori, hovedråvare, tid, vanskelighet, rest og tilbehør. Da leses
   kilden én gang, ikke fem.
4. **Bruk enkelt tilbehør.** «Kokte poteter», «ris» og «grovt brød» som ferdige byggeklosser gjør mange retter til hele måltider.
5. **Kjør i partier på høyst 10**, som er grensen per henting i dag, og mål hvert parti før neste.

### Hva kilden faktisk har

Wikibooks er den eneste godkjente eksterne oppskriftskilden. Den har omtrent 500 sider merket som hovedrett, 390 vegetariske og 260
veganske. Antallet er ikke problemet. **Kvaliteten er ujevn.** Vi prøvde å lese 14 mulige middager 27.12.2026. Kilden slapp oss inn på
sju og avviste resten fordi vi spurte for ofte, også med et halvt minutts pause.

| Lest | Porsjoner | Tid | Mengder | Vurdering |
|---|---|---|---|---|
| Mejadra, linser og ris | 3–4 | 30 min | Gram, men de stemmer ikke med koppemålene (1 kopp linser er nær 190 g, ikke 100) | Vegansk, men neppe rask: linser 24 min, ris nær 20 og stekt løk til slutt blir godt over 30 min etter hverandre. Merket som tilbehør, ikke hovedrett. Gramtallene gir bare ca. 210 kcal uten olje |
| Aspargesfrittata | 4 | mangler | Klare, bortsett fra «1 bunt» | Få og korte steg. Lett, trenger brød |
| Chole, kikertgryte | mangler | mangler | Kopper | God hverdagsrett. Bløtlegges over natten |
| Koshary, ris, linser og pasta | 7 | mangler | Kopper | Helt måltid, god som rest. Bløtlegges |
| Chili med svarte bønner | 12 | 4 timer | Volum | Storkoking. Bløtlegges |
| Pasta e fagioli | 6 | 2–3 timer | Kopper og pund | 2,4 dl olivenolje i gryta. Lite grønnsaker |
| Frikadeller | mangler | mangler | Gram for kjøttet | Vanlig hverdagsmat, trenger poteter og grønnsaker |

Bare én av sju oppgir både porsjoner, tid og gram, og der er gramtallene tvilsomme. Bare én oppgir høyst 30 minutter. Det er et lite, håndplukket
utvalg, men det peker mot to ting: **raske hverdagsmiddager blir flaskehalsen**, og vi må regne med å forkaste en del sider. Spørsmålet om en norsk
kilde bør derfor tas etter prøvepartiet, ikke mye senere. Egne familieoppskrifter fra Peder er alt godkjent og kan fylle hull når som helst.

### Hva samlingen bør inneholde

Forslag til 48 middager. Radene er hovedgruppe og summerer til 48. Fordelingen mellom kjøtt, fisk og vegetar er delvis et
verdivalg (se del 7).

| Hovedgruppe | I dag | Mål | Særlig mangel |
|---|---:|---:|---|
| Linser, bønner, kikerter og erter | 2 | 12 | Raske retter med hermetiske belgvekster |
| Pasta, korn og grønnsaker, vegetarisk | 1 | 8 | Ovnsretter, wok, risotto |
| Egg og ost | 0 | 6 | Enkle hverdagsretter |
| Tofu, sopp og nøtter | 0 | 4 | Raske veganske retter |
| Fisk og sjømat | 0 | 9 | Minst 4 med fet fisk |
| Kylling og annet fjørfe | 0 | 5 | Gryter med rester |
| Storfe, svin og lam | 0 | 4 | Vanlig norsk hverdagsmat |

På tvers av gruppene, minst: 24 med høyst 30 minutter aktiv tid, 16 med høyst 30 minutter totaltid (10 av dem veganske), 17
veganske, 15 til høyst 25 kr per porsjon, 15 som egner seg som rest, 17 uten gluten, 20 uten melk og 6 matkulturer med minst 3
retter hver. Del 6 setter minstemålet: én uke med tre alternativer krever 10 retter som passer, og to uker krever 17.

### Anbefalt første utvidelse

**Prøveparti: 4 middager som hver prøver noe nytt**

| Plass | Første kandidat | Prøver | Status |
|---|---|---|---|
| Rask vegansk med belgvekster | Mejadra | Mengder og tid som ikke stemmer, ris som rest | Lest. Merket som tilbehør, og trolig over 30 min |
| Fet fisk | Crispy Salmon | Første fisk: pris, klima, dyrevelferd og holdbarhet | Ikke lest |
| Kylling som gir rester | Chicken Paprikash | Første kjøttrett, rest dag 2 | Ikke lest |
| Vegetarisk med egg | Aspargesfrittata | Rett som trenger enkelt tilbehør | Lest |

Plassene ligger fast, kandidatene kan byttes. **Plassen «rask» er ikke sikret:** Mejadra klarer trolig ikke 30 minutter, så vi leter først etter en
raskere rett, for eksempel med hermetiske belgvekster. Hver side leses før den velges. Den forkastes hvis vesentlige mengder må gjettes eller retten ikke
kan bli en vanlig norsk middag. Vi leser høyst ti sider for å finne de fire.

**De neste 12**

| Gruppe | Antall | Kandidater (navn i kilden) |
|---|---:|---|
| Belgvekster | 4 | Chole, Koshary, Black Bean Chili, Eggplant and Chickpea Skillet\* |
| Tofu, pasta og grønnsaker | 3 | Rice with Tofu and Nuts\*, Black Bean Stir-Fry\*, Garlic Parmesan Pasta\* |
| Fisk | 3 | Baked Cod\*, Fisherman's Casserole\* og én til med fet fisk |
| Kylling | 1 | Chicken Tikka Masala\* |
| Svin eller blandet kjøtt | 1 | Frikadeller |

\* Bare tittelen er sett. Minst 6 av de 12 skal ha høyst 30 minutter aktiv tid. Finner vi ikke det i Wikibooks, stopper vi og sier fra, i stedet for å
fylle opp med trege retter. Frikadeller med kalv krever at dyrevelferd for storfe er avklart
([#760](https://github.com/peohol/etisk-mat/issues/760)).

**Resultat:** 19 middager med dagens tre, minst 12 av dem vegetariske. Det er nok til Devs krav for å vise motoren: to uker uten
gjentakelse og minst fire vegetarmiddager i uka. Marginen er liten når brukeren også har fravalg eller tidskrav.

## 3. Kombinasjoner som hele måltider

Dagens synlige retter gir disse kandidatene. Tallene er per person og regnet med appens data. Ingen er godkjent.

| Kandidat | kcal | Protein | Kommentar |
|---|---:|---:|---|
| Rød linsesuppe og to bruschetta | ca. 450 | 19 g | Best av dagens. Vegansk hvis brødet er det |
| Gulrotsuppe og osteomelett | ca. 550 | 34 g | Mulig, men lite fiber og høyt klimaavtrykk fra osten |
| Grønnsaksuppe og osteomelett | ca. 470 | 34 g | Som over |
| Falafel med en halv porsjon tzatziki og en halv porsjon tabbouleh | ca. 760 | 27 g | Falafel er allerede et helt måltid. Gir variasjon, ikke ny middag |

**En kombinasjon kan godkjennes når**

- den har en tydelig proteinkilde, grønnsaker eller belgvekster, og noe mettende som brød, ris, potet eller pasta
- samlet energi og protein er regnet ut og vist. Det er ingen fast grense
- noen har lest begge fremgangsmåtene og kontrollert at tid, ovn, plater og utstyr går opp
- alle delene er synlige, uten åpne saker, og passer sammen på et norsk middagsbord eller i matkulturen de kommer fra

Én agent foreslår, en annen kontrollerer. Peder godkjenner regelen, ikke hver kombinasjon.

**Motoren trenger:** fast id, delene med rolle og mengde per person, hvilke måltider den passer til, samlet aktiv tid og totaltid når
delene lages sammen, og status. Næring, pris, allergener og skår regnes ut fra delene. Er samlet tid ikke kontrollert, er den
ukjent, aldri summen. Tilbehør uten egen oppskrift må kunne være en ingrediens med gram per person. Endres en av
delene vesentlig, må kombinasjonen kontrolleres på nytt.

## 4. Metoder og datakrav

### Tid

| Begrep | Betydning |
|---|---|
| Aktiv tid | Tiden hendene er opptatt eller du må stå ved komfyren |
| Totaltid | Fra du begynner til maten kan spises, uten lang forberedelse |
| Forberedelse i forveien | Bløtlegging, heving eller kjøling som må skje før, for eksempel kvelden før |

- **Kilden alene holder ikke.** Ingen av kildene våre oppgir aktiv tid. Kildens totaltid kan være feil: coleslaw oppgir 10 minutter,
  men skal stå i minst 20. Bananbrød oppgir 1 time, som er steketiden alene.
- **Anbefalt metode:** Samme som i Devs plan. Én agent anslår tiden steg for steg etter en felles liste med tid for vanlige håndgrep og
  ventetid fra kilden. En annen kontrollerer mot kilden og lista. Godkjent anslag lagres som intervall merket «anslått». Blir de ikke enige, står tiden tom.
- **Krav:** «Høyst 30 minutter» prøves mot øvre grense. Kildens tid beholdes ved siden av og avviket vises for kontrolløren.
- **Kontroll av metoden:** Lista over håndgrep er skjønn til den er målt. Senere faktiske tider er fasiten. Mål hvor ofte de havner i
  intervallet, og juster lista. Vi fant ingen god studie å bygge tallene på.
- Peder sa ja til merkede anslag på tid og vanskelighet 01.01.2027 ([ADR 20270101-jzmf](../adr/20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md)).

### Vanskelighetsgrad

Tre nivåer, satt etter det vanskeligste i oppskriften. Tid teller ikke, fordi en lang gryte kan være enkel.

| Nivå | Kriterium |
|---|---|
| Enkel | Én ting om gangen. Kutte, koke, steke, blande. Tåler litt feil |
| Middels | To ting samtidig som må bli ferdige sammen, eller én teknikk som kan mislykkes, som jevning eller forming |
| Krevende | Flere samtidige ting, nøyaktig temperatur eller tid, eller teknikk som krever øvelse, som gjærdeig eller frityr i dyp olje |

Wikibooks har sin egen skala fra 1 til 5 på nesten alle sidene. Den er satt av ulike bidragsytere og brukes bare til å oppdage uenighet.

### Holdbarhet, pakninger, rester og svinn

Metoden finnes i [holdbarhet](../product/holdbarhet-og-oppbevaring.md) og [pakninger](../product/pakninger-spiselig-andel-og-svinn.md). Regelen for
rester er vedtatt: innen dag 2, dag 3–4 med «sjekk maten først», aldri senere. Dette mangler:

- **Rest per oppskrift:** egnet, uegnet eller ukjent, om den kan fryses, og hvorfor. Vilkårene for kokt ris og pasta er
  foreslått, ikke vedtatt. Ukjent foreslås ikke
  som rest.
- **Holdbarhet per vare:** start med varene motoren faktisk får til overs, som friske urter, bladgrønt, meieri og åpnet hermetikk. Fersk
  spinat og åpnet meieri har fortsatt hull. Der sier appen «sjekk varen».
- **Pakninger:** flere størrelser per vare, og om den selges i pakke, stykk eller løsvekt. Start med de 30 varene som brukes i flest middager.

### Ernæring over tid

Metoden og Peders seks valg står i [forslag 09](../scoring/proposals/09-ernaeringsdekning-over-tid.md). Motoren skal først bare vise hva middagene bidrar med. Vitamin A og salt må rettes først
([#846](https://github.com/peohol/etisk-mat/issues/846)). Koketap av folat og vitamin C er ikke med i beregningen og må sies.

### Skårer uten dobbelttelling

| Brukeren prioriterer | Motoren bruker | Vises bare som opplysning |
|---|---|---|
| Helse, miljø eller dyrevelferd | De valgte | Etikk |
| Etikk | Bare etikk | Helse, miljø, dyrevelferd |
| Lite svinn og lav pris | Pris av det som kjøpes. Da er svinnet alt med | Verdien av det som blir til overs |
| Helse for hele kostholdet | Næringsdekning og kostråd over uka | Helseskår per rett |

Første og siste rad er vedtatt. Resten er faglig anbefaling. Skårer med lav sikkerhet eller forskjeller mindre enn usikkerheten skal ikke avgjøre
valget. **Smak, fravalg og variasjon er brukerens ønsker.** De påvirker rekkefølgen, men endrer aldri en skår.

### Variasjon

Hver middag får én eller to hovedråvarer, valgt etter hva retten er bygget rundt, ikke hva som veier mest. Gruppen (fisk, belgvekst osv.) utledes av
koden. Matkultur settes bare når kilden eller retten er tydelig, fra en kort, lukket liste. Den beskriver opphav til retten og er aldri et kvalitetsstempel.

Beslektede varer som koriander og korianderfrø føres i en liten, kontrollert liste. Den får appen til å spørre, aldri til å utelukke mer enn brukeren ba om.

### Personlige anslag

- **Tid:** Start med oppskriftens anslag ganget med en personlig faktor. Med få målinger ligger faktoren nær 1 (testmeny 11), og Dev foreslår å bruke den først etter fem egne målinger. En mer avansert modell
  tas bare i bruk hvis den treffer bedre på senere måltider.
- **Vanskelighet:** Vis oppskriftens nivå og brukerens egen vurdering hver for seg til det finnes mange vurderinger. Et snitt av «enkel» og «krevende» sier lite.
- **Skjevheter:** De som registrerer, er trolig mer interesserte enn andre. Folk lager retter de tror de mestrer. Noter derfor porsjoner, og om det er første gang.
- Slike anslag endrer aldri oppskriftens felles tid automatisk. Felles bruk av data krever eget samtykke.

### Statistikk

Tell tilberedninger, måltider og spiste porsjoner hver for seg. Vis alltid hvor mange som har data («pris for 5 av 6»). Regn kostnad som sum delt på
spiste porsjoner, ikke som snitt av snitt. Ikke fyll hull med null. Sammenlign like lange perioder, og marker når formel, pris eller oppskrift er endret. Kall en endring en
utvikling bare når begge perioder har nok registreringer. Vi følger Devs forslag om minst ti registrerte måltider i hver, som et praktisk valg.

## 5. Kvalitet uten unødig tidsbruk

| Må være på plass fra start | Kan komme senere | Kan være usikkert, men må vises |
|---|---|---|
| Kilde, ingredienser og gram for alt vesentlig | Vanskelighetsgrad | Porsjoner anslått og kontrollert |
| Allergener og kosthold (vegansk, vegetarisk) | Pakningsstørrelser | Aktiv tid og totaltid som intervall |
| Måltid, rolle og om retten er et helt måltid | Holdbarhet per vare | Pris fra få butikker eller justert pris |
| Hovedråvare | Matkultur når den er uklar | Skår med lav sikkerhet |
| Energi og protein per porsjon | Næringsstoffer utover hovedtallene | Rest: «ukjent» |
| Tid, eller tydelig «ukjent» | Beslektede varer | Koketap |

**Forholdsmessig kontroll:**

- Alle nye oppskrifter får én uavhengig kontroll av mengder, allergener, porsjoner, kategori og «helt måltid» mot kilden.
- Tid, vanskelighet og rest kontrolleres i samme gjennomlesning, ikke som egne oppgaver.
- Alle fire i prøvepartiet regnes også ut for hånd. Senere er én av fem nok, valgt tilfeldig. Er en av dem vesentlig feil, kontrolleres hele partiet.
- Koden finner det koden kan: mengder som mangler, uvanlig energi per porsjon, tid kortere enn ventetiden i stegene og avvik fra kildens vanskelighetsgrad.
- Et vesentlig funn som går igjen, rettes i reglene før neste parti.

## 6. Når er det godt nok?

| Mål | Etter 4 + 12 | Etter 40–50 |
|---|---|---|
| Middager som oppfyller alle startkravene | minst 18 | minst 45 |
| Prøvemenyer A–H som kan fylles uten brudd på krav | minst 3 av 8 | 8 av 8 |
| To uker uten gjentakelse, minst fire vegetarmiddager i uka, uten fravalg (Devs krav) | ja | ja, også hver for seg med vegansk, uten gluten og høyst 30 min aktiv tid |
| Alternativer til en tilfeldig dag når resten er låst | minst 2 | minst 3 |
| Kjent tid (kilde eller kontrollert anslag) | alle nye middager | minst 95 % |
| Vesentlige feil i uavhengig etterkontroll | ingen om allergener, høyst 1 av 10 ellers | ingen om allergener, høyst 1 av 20 ellers |
| Allergen- eller kostholdsmerke som er feil | 0 | 0 |
| Spørsmål til Peder per 10 oppskrifter | høyst 2, og bare om nye regler | høyst 1 |
| Agenttid, nye ingredienser og oppgaver per middag | måles | lavere enn i første parti |

Dette er minstetall. Med flere krav samtidig trengs flere retter. Grensene er forslag og justeres
etter prøvepartiet.

## 7. Avklaringer

**Verdivalg Peder må ta**

| Valg | Når | Anbefaling |
|---|---|---|
| Kan appen vise kontrollerte anslag på tid og vanskelighet når kilden ikke oppgir det? Dev legger dette frem | Før prøvepartiet vises med tid | Ja, merket som anslag, og tid som intervall |
| Hvor mye kjøtt og fisk skal samlingen ha? | Før partiet etter de 12 | Som tabellen: 30 av 48 vegetariske, 9 fisk, 9 kjøtt. Den følger retningen i kostrådene: mer belgvekster og fisk, begrenset rødt kjøtt |
| Hvor mye skårer og variasjon skal bety som standard? Dev og Kunnskap legger det frem sammen | Før motoren vises | Velg ut fra ferdige eksempelmenyer |
| Skal personlige tidsanslag kunne oppfylle en absolutt tidsgrense? | Fase 6 | Bare med margin, og ikke fra start |
| Reglene for når en rett eller kombinasjon er et helt måltid (del 3) | Før motoren | Godkjenn reglene, ikke hver kombinasjon |
| Trengs en norsk oppskriftskilde? | Etter prøvepartiet | Sannsynlig, for raske hverdagsmiddager. Vi legger da frem én konkret kilde. Egne familieoppskrifter er alt godkjent |

**Faglige anbefalinger vi avgjør selv innen vedtatte rammer:** hovedråvare, matkultur, kriteriene for vanskelighet (ikke om anslag kan vises), den enkelte kombinasjonen, rest og beslektede varer.

**Allerede vedtatt, tas ikke opp igjen:** kilder og regel for holdbarhet, ernæring over tid, etikk utenfor når delene prioriteres.

## 8. Avhengigheter til Dev

| Behov | I dag | Haster? |
|---|---|---|
| Nye oppskrifter, kategorier, porsjoner, mengder, priser, næring og klima | Kan leveres nå | – |
| Hele flyten fra ny innsending til ferdig ([#696](https://github.com/peohol/etisk-mat/issues/696)) | Ikke prøvd ende til ende. Prøvepartiet er prøven | Før de 12 |
| Felt for tid, forberedelse, hovedråvare og helt måltid | Bygget 01.01.2027 | Før motoren, ikke før prøvepartiet |
| Felt for vanskelighet, rest og matkultur | Bygget 01.01.2027 | Kan følge samtidig |
| Måltidsmodell med kombinasjoner og enkelt tilbehør | Krever kode | Før motoren |
| Verktøy for å fylle feltene på publiserte oppskrifter | Krever kode | Sammen med feltene |
| Samlet «Gjør synlig» | Én og én i dag | Før større partier |
| Flere pakninger per vare og holdbarhetsfelt | Krever kode | Fase 4 |

**Mellomløsning:** I prøvepartiet skriver vi menyopplysningene i én JSON-fil i formatet avtalt i #835. Dev kan da lese dem inn når feltene er klare. Ingen
oppskrifter må kjøres på nytt. Fila er kontrollert og ligger i [menyopplysninger-provepartiet.json](../product/menyopplysninger-provepartiet.json). Tilsvarende for de
12 neste ligger i [menyopplysninger-tolv-middager.json](../product/menyopplysninger-tolv-middager.json).

**Ansvar:** Kunnskap eier innhold, kriterier, anslagsmetoder, kombinasjoner og fasit. Dev eier felt, motor, app og MCP.

## 9. Rekkefølge

| Steg | Hva | Ferdig når |
|---|---|---|
| **1. Bestill først** | Prøveparti på 4 middager med alle menyopplysninger | Alle fire er kontrollert og håndregnet, og tidsbruk og feil er målt |
| 2 | 12 middager til, justert etter steg 1 | Kravene i første kolonne i del 6 er nådd |
| 3 | Enkelt tilbehør og de første kombinasjonene | Motoren kan bruke dem. Krever Devs måltidsmodell |
| 4 | Partier på høyst 10 til 40–50 | Andre kolonne i del 6 er nådd |
| 5 | Pakninger og holdbarhet for de mest brukte varene | Svinnprøvene går opp med ekte varer. Sammen med fase 4 |

Steg 1 og 2 kan gå mens Dev lager kalender og matlagingsflyt. Vi oppgir ingen dato for 40–50 før steg 1 er målt.

## 10. Målt i prøvepartiet

Fire middager, 28.12.2026 ([#857](https://github.com/peohol/etisk-mat/issues/857)). Tall fra agentkøen, GitHub og kjøringene.

| Mål | Resultat |
|---|---|
| Fra bestilling til alle fire var ferdige i filene | ca. 8 timer (03:37–11:45 UTC) |
| Fra innsending til ferdig, per rett | frittata 1,3 t, kyllinggryte 3,1 t, kikertgryte 7,3 t, laks 7,4 t |
| Aktiv tid i agentkøen, arbeid og kontroll samlet | ca. 1,6 timer, altså ca. 24 minutter per rett (rettet 29.12.2026 fra 3 timer og 45 minutter, etter ny telling av tiden fra uttak til levering). Håndregning, koding og kjøring av oppskrifter kommer i tillegg og er ikke målt |
| Oppgaver i køen | 65 arbeidsoppgaver og 67 kontroller, ca. 33 per rett |
| Ingredienser | 7 nye, medregnet tørket basilikum, som ble skilt fra fersk. «Frukt» falt bort og er ikke med. 8 andre manglet ett eller flere tall |
| Kjøringer per rett | 2, 5, 6 og 7 |
| Forslag avvist i kontroll | 3 av 67 (to priser og ett foreldet forslag) |
| Saker til Dev | 12, i hovedsak regler koden manglet |
| Nye regler Peder måtte avgjøre | 4, på to kort. Målet er høyst 2 per 10 retter |
| Plasser som ikke ble fylt | 1 av 4: den veganske retten er ikke rask |
| Meldt klare med kjente feil | 2 av 4. Frittataen hadde feil vegetarmerke (#880). Kyllinggryten hadde for lav kyllingpris (#886) og regnet tørket basilikum som fersk (#887); prisen gikk fra 55,33 til 62,29 kr per porsjon. Alt er rettet, og ingen kjente feil gjenstår |

**Det som tok tid**, var ikke å finne tall, men mengder kilden ikke oppgir og regler koden manglet: vekt med bein, panering,
olje i ovnen, ris til servering og hermetikk. Frittataen, som ikke trengte ny kode, var ferdig på 1,3 timer. De to siste rettene ventet
også på svar fra Peder.

**Hva det betyr for resten.** Vi har 7 middager og mangler 33–43 for å nå 40–50. Av de fire nye er bare kikertgryten et helt
måltid til middag alene; de andre trenger tilbehør. Med samme oppgavemengde som nå ville
det tatt 13–17 timer aktiv tid i køen. Vi venter mindre, siden reglene er på plass og flere ingredienser går igjen, men det er ikke
målt. Fire retter er for få til å love en dato. Mål på nytt etter de 12 neste.

**Anbefalte endringer før de 12 neste**

1. Les kilden etter mengder, porsjoner og tid **før** retten velges. Høyst én linje uten mengde per rett, utenom salt, krydder og olje.
2. Fyll plassen for en rask vegansk middag først, og ta med minst fire retter på høyst 30 minutter. Finnes de ikke i Wikibooks,
   legges spørsmålet om en norsk kilde (del 7) frem da.
3. Samle alle regelspørsmål fra første gjennomlesning av hele partiet på ett kort.
4. Kjør en rett på nytt først når alle dens saker er avgjort, så antallet kjøringer går ned mot to.
5. Regn én av fem retter for hånd, som planlagt i del 5. Laks, kylling, kikerter og egg er nå dekket.
6. Meld en rett klar først når kjente feil i merker, pris og næring er rettet.

## 11. Målt i partiet på tolv

Tolv middager, 28.–29.12.2026 ([#908](https://github.com/peohol/etisk-mat/issues/908)). Samme kilder som i del 10. Tall for køen gjelder alle
ingrediensoppgaver i perioden og sakene på de tolv rettene. Aktiv tid er tiden en oppgave var reservert.

| Mål | Prøvepartiet (4) | Partiet på tolv |
|---|---|---|
| Fra bestilling til alle var regnet og kontrollert | ca. 8 timer | 15,5 timer (18:29–10:02 UTC). Åtte var ferdige etter 4,8 timer. Resten ventet på fire svar fra Peder og ny kode |
| Aktiv tid i agentkøen, arbeid og kontroll samlet | ca. 24 min per rett | ca. 11 min per rett (2,2 timer i alt) |
| Oppgaver i køen, arbeid og kontroll samlet | ca. 33 per rett | ca. 26 per rett (154 arbeidsoppgaver og 159 kontroller) |
| Nye ingredienser | 7 | 14 |
| Kjøringer per rett | 2, 5, 6 og 7 | 2 til 6, midterste verdi 3 |
| Forslag avvist i kontroll | 3 av 67 | 6 av 159 |
| Saker til Dev | 12 | 17, og tre er fortsatt åpne ([#910](https://github.com/peohol/etisk-mat/issues/910), [#915](https://github.com/peohol/etisk-mat/issues/915), [#942](https://github.com/peohol/etisk-mat/issues/942)) |
| Nye regler Peder måtte avgjøre | 4, på to kort | 4, på to kort. Målet på høyst 2 per 10 retter er ikke nådd |
| Høyst 30 minutter aktiv tid (anslag) | ikke satt mål | 7 av 12. Målet var 6 |
| Helt måltid til middag alene | 1 av 4 | 3 av 12: pastaen, fiskegryten og laksen med chilisaus |

Håndregning, koding og kjøring av oppskrifter er ikke med i aktiv tid og er ikke målt. Prisen på frikadellene ble rettet fra 44 til 42 kr etter at retten
var meldt klar ([#951](https://github.com/peohol/etisk-mat/issues/951)). Revisjonen av stegene ([#959](https://github.com/peohol/etisk-mat/issues/959)) er en egen bestilling og
er ikke med. Fire retter venter på den før de meldes klare.

**Hva det betyr.** Vi har 19 middager, 11 av dem vegetariske. Planen sa minst 12. Det er fortsatt nok til fire vegetarmiddager i uka i to uker. Det mangler 21–31 for å nå 40–50. Aktiv tid
per rett ble omtrent halvert, mens antall oppgaver per rett bare falt fra ca. 33 til 26. Det gikk raskere fordi reglene var på plass og ingrediensene gikk igjen. Det som stopper nå, er nye mengdeord i kilden og hull i
næringstabellen, ikke antall agenter.

**Den største svakheten er tilbehøret.** Ni av tolv retter mangler grønnsaker, noe mettende eller protein for å være en hel middag. Flere slike
retter gjør ikke motoren mye bedre før den kan legge til tilbehør.

**Anbefalt før neste parti**

1. Lag først noen få enkle tilbehør, som kokte poteter, salat, råkost og brød, og godkjenn reglene for kombinasjoner i del 3.
2. Velg deretter retter som er hele måltider alene, og minst halvparten vegetariske.
3. Behold leseregelen fra del 10. Kjør importen for hele partiet først, så alle regelspørsmål kan samles på ett kort samme dag.
