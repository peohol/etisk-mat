# Faglig grunnlag for standardporsjoner

31. desember 2026 · Etisk mat Kunnskap · Status: utredning, ikke vedtatt metode

Del av utredningen av porsjonssystemet. Tallene per oppskrift står i `vurdering.json` og `uttrekk.generated.json`.
Hver verdi er merket med hva slags kunnskap den bygger på:

- **[E] Empirisk:** hva folk faktisk spiser.
- **[N] Normativ:** anbefaling eller planleggingstall fra en fagmyndighet.
- **[K] Konvensjon:** vanlig praksis på kjøkkenet og ved bordet.
- **[M] Modellvalg:** vårt eget valg. Kan endres uten at noen kilde tar feil. **Alle regler og grenser i del 5–8 er [M]** når ikke annet står.

## Kort svar

1. **Referansene på 400, 500 og 600 kcal for frokost, lunsj og middag kan beholdes.** De er
   modellvalg, ikke målte porsjoner. 600 kcal til middag ligger i nedre del av det kildene spenner over: 344–588 kcal for tallerkener vi har satt
   sammen av Matvaretabellens porsjoner, 675 for 30 % av appens dagsreferanse, og ca. 890 for middagen nordmenn oppga i Norkost 3, medregnet drikke og dessert.
2. **Energi alene kan ikke bestemme porsjonen.** Skulle grønnsaksuppen gitt 600 kcal, måtte porsjonen vært på 4 kg.
   Vekten på ferdig mat må telle like mye, og ingen av delene skal rette noe automatisk.
3. **En middagsrett er ofte ikke et helt måltid.** I tallerkenene vi har satt sammen, står hoveddelen for rundt 55 % av energien. Uten det
   skillet ser vanlige retter med kjøtt og fisk feilaktig for små ut.
4. **Det finnes gode norske porsjonsvekter i en kilde vi alt bruker.** Matvaretabellen oppgir gram per porsjon for 560 matvarer og retter.
5. **Tre nye fagopplysninger trengs på en oppskrift:** hvilke måltider hovedretten er et helt måltid til alene, hva den spises med når
   den ikke er det, og hvilken vanlig porsjonsvekt den måles mot. Resten kan utledes av kategoriene vi har.

## 1. Kilder

| Kilde | Type | Brukt til | Lest |
|---|---|---|---|
| [Matvaretabellen](https://www.matvaretabellen.no/) (Mattilsynet), porsjonsvekter i [foods.json](https://www.matvaretabellen.no/api/nb/foods.json) | [E], [K] | Gram per porsjon, energi, utbytte | Direkte, 31.12.2026 |
| [Mål, vekt og porsjonsstørrelser for matvarer](https://www.mattilsynet.no/mat-og-drikke/matvaretabellen/mal-vekt-og-porsjonsstorleikar) (Mattilsynet, UiO og Helsedirektoratet, 2015) | [E] | Hva porsjonsvektene bygger på | Omtalen direkte. Heftet bare i søkeutdrag |
| [Norkost 4](https://www.helsedirektoratet.no/rapporter/norkost-4/resultater/inntak-av-energi-og-naeringsstoffer) (Helsedirektoratet), 1964 voksne | [E] | Faktisk energiinntak per dag | Direkte (API) |
| Norkost 3 (2010–11), i [Myhre m.fl.](https://doi.org/10.1017/S1368980014002481) | [E] | Andel av energien per måltid | Bare søkeutdrag |
| [Referanseverdier for energi](https://www.helsedirektoratet.no/rapporter/referanseverdier-for-energi-og-naeringsstoffer/anbefalinger-om-energi-og-naeringsstoffer-ved-planlegging-av-kosthold/energiinntak) (Helsedirektoratet, bygger på NNR 2023) | [N] | Energibehov for voksne | Direkte (API) |
| [Mat og måltider i skolen](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-skolen/del-3-mat-og-maltider-i-videregaende-skole/mat-og-drikketilbudet-bor-bygge-pa-helsedirektoratets-kostrad) (Helsedirektoratet) | [N] | Fordeling av energi på måltider | Direkte (API) |
| [Mål, vægt og portionsstørrelser](https://backend.orbit.dtu.dk/ws/portalfiles/portal/54035130/maal_vaegt_portionsstoerrelser_marts_13.pdf) og [kostråd til professionelle køkkener](https://www.food.dtu.dk/english/-/media/institutter/foedevareinstituttet/publikationer/pub-2022/notat-om-fagligt-grundlag-for-kostraad-til-professionelle-koekkener.pdf) (DTU) | [E], [N] | Nordisk kontroll | Bare søkeutdrag |
| [400-600-600](https://www.gov.uk/government/news/behind-the-headlines-calorie-guidelines-remain-unchanged) (Public Health England, 2017) | [N] | Internasjonal kontroll | Bare søkeutdrag |

Verdier fra kilder vi bare har sett i søkeutdrag, er brukt som støtte. Ingen av våre tall hviler på dem alene. Selve NNR 2023
og heftet fra 2015 er ikke lest i sin helhet, fordi nettstedene er sperret i arbeidsmiljøet.

**Svakheter.** Porsjonsvektene er gjennomsnitt for voksne og bygger på Norkost 3 og kokebøker, så de er dels målt og dels konvensjon. De er over ti år gamle, og folk
oppgir ofte å spise mindre enn de gjør. Fordelingen på måltider er laget for skoleelever. Vi fant ingen kilde som sier
hvor mange kcal en middagsoppskrift «skal» ha per porsjon.

## 2. Energi per måltid

### Hva en dag er

| Grunnlag | kcal per dag |
|---|---:|
| Faktisk inntak, voksne (Norkost 4: 9,3 MJ) [E] | ca. 2220 |
| Kvinner / menn (Norkost 4: 8,0 / 10,6 MJ) [E] | ca. 1910 / 2530 |
| Behov 25–50 år, lite aktive kvinner / menn (8,0 / 9,9 MJ) [N] | ca. 1910 / 2370 |
| Behov 25–50 år, noe aktive kvinner / menn (9,0 / 11,3 MJ) [N] | ca. 2150 / 2700 |
| Appens dagsreferanse ([reference-intake 1.1.0](../../scoring/reference-intake-1.1.0.md)) [M] | 2250 |

### Hvordan dagen fordeles

| Måltid | Skoleretningslinjen [N] | av 2250 kcal | Norkost 3 [E] | Forslag [M] | Kontrollintervall [M] |
|---|---:|---:|---:|---:|---:|
| Frokost | 20 % | 450 | ca. 21 % (470 kcal) | **400** | 250–550 |
| Lunsj | 25 % | 563 | ca. 32 % (710 kcal) | **500** | 350–700 |
| Middag | 30 % | 675 | ca. 40 % (890 kcal) | **600** | 400–800 |
| Kveldsmat | 10 % | 225 | – | **250** | 150–450 |
| Mellommåltid | 15 % | 338 | ca. 11 % (240 kcal) | **200** | 100–350 |

Kaloriene for Norkost 3 er prosenten av dagens inntak i Norkost 4 (2220 kcal), altså en blanding av to undersøkelser. Prosentene summerer til
mer enn 100, trolig fordi hvert måltid er regnet blant dem som spiste det.

**Det folk oppgir å spise, ligger høyere enn forslagene,** og for middag og lunsj også over de øvre grensene på 800 og 700. Drikke, dessert og annet ved siden av
er med i tallene og forklarer noe av forskjellen, men vi vet ikke hvor mye. Vi legger oss likevel lavere, fordi en
oppskrift sjelden dekker alt i måltidet, og fordi en retning mot større porsjoner gir mer mat og mer svinn. Det er et valg, ikke et funn.

### Kontroll mot tallerkener vi har satt sammen

Satt sammen av Matvaretabellens porsjoner: hoveddel, potet 170 g, ris 160 g eller brød 80 g, og i flere av dem gulrot 100 g og
saus 75 g. Vektene er kildens, men sammensetningen er vår [M]. Drikke,
smør, dessert og i de fleste også saus mangler, så energien er trolig for lav. Dette er en rimelighetskontroll, ikke en måling av norske middager.

| Middag | Gram | kcal | Hoveddelens andel |
|---|---:|---:|---:|
| Fiskegryte med potet | 470 | 344 | 0,58 |
| Linsesuppe med to skiver brød | 430 | 349 | 0,45 |
| Gulrotsuppe med to skiver brød | 430 | 352 | 0,46 |
| Kokt torsk, potet og gulrot | 470 | 367 | 0,55 |
| Bønnegryte med ris | 460 | 379 | 0,53 |
| Kyllinggryte med ris | 460 | 382 | 0,53 |
| Kyllingfilet, ris og gulrot | 410 | 431 | 0,53 |
| Chili con carne med ris | 460 | 457 | 0,61 |
| Elggryte med potet | 620 | 467 | 0,69 |
| Melpanert torsk, potet og gulrot | 470 | 473 | 0,65 |
| Ovnsstekt laks, potet og gulrot | 420 | 477 | 0,65 |
| Kjøttkaker, potet, gulrot og brun saus | 495 | 484 | 0,55 |
| Fiskesuppe med to skiver brød | 430 | 503 | 0,62 |
| Laks, potet, gulrot og hvit saus | 495 | 563 | 0,55 |
| Fiskegrateng, potet og gulrot | 545 | 588 | 0,72 |

Tre ferdigmiddager i samme tabell veier 490–590 g og har 466, 514 og 779 kcal. Søkeutdrag fra DTU antyder 2000–2430 kJ (ca. 480–580
kcal) for et varmt måltid, men målgruppen er uklar og tallet er ikke bekreftet i originalen. Public Health England har 600 kcal til middag.

### Vurdering av arbeidshypotesene

- **Middag 600 (400–800): beholdes.** Tallerkenene over ligger under, og dagsreferansen og Norkost 3 over. 800
  dekker den tyngste ferdigmiddagen. Seks av de 15 tallerkenene ligger under 400, og derfor trengs regelen for vannrik mat under. 600 er også 30 % av 2000 kcal, energinivået på matvareetiketter.
- **Lunsj 500 og frokost 400: beholdes.** De er 25 og 20 % av 2000 kcal. Public Health England har også 400 til frokost, men 600 til lunsj. Vi velger 500
  fordi den norske retningslinjen gir lunsj en mindre andel enn middag. En porsjon havregrøt med melk (350 g) har 262 kcal,
  så nedre grense på 250 passer.
- **Mellommåltid 200: beholdes, men øvre grense settes til 350.** Et vanlig kakestykke på 80 g har rundt 200–350 kcal.
- **Kveldsmat manglet.** Kategorien finnes i appen og trenger egne tall. 250 er nær 10 % av dagen og en porsjon grøt.
- **Vannrik mat får lavere nedre grense.** Et helt måltid med minst vanlig vekt (450 g ferdig mat) godtas ned til 85 % av nedre energigrense uten
  unntak: 340 kcal til middag, omtrent som den letteste tallerkenen. Ellers ville bønnegryte med ris trengt et unntak, og modellen ville
  straffet mat med mye grønnsaker.
- **Valget er lite følsomt.** Settes middag til 650 i stedet for 600 kcal, avhenger virkningen av hva som flyttes:
  - Bare referansen: ingen retter får et annet forslag. Regelen i del 7 bruker grensene, ikke midten.
  - Grensene følger med i samme forhold (433–867): 2 av 38 får én porsjon færre, spagetti med laks og auberginepannen.
  - Grensene flyttes 50 kcal opp (450–850): 4 av 38 får én porsjon færre, auberginepannen, karrigryten, koshary og lysingen.
  - Til sammenligning: Velges antallet bare etter energi, som i modell C, får 6 av 20 hovedretter til middag én porsjon færre.

Tallene er sammenligningsgrunnlag for voksne. De er ikke råd om hvor mye noen bør spise, og de passer ikke for små barn.

## 3. Vekt på ferdig mat

| Type | Gram ferdig mat | Grunnlag |
|---|---:|---|
| Suppe | 350 | Matvaretabellen, nesten alle supper |
| Gryte, pastarett, lasagne, pizza, pytt i panne | 300 | Matvaretabellen |
| Lapskaus og elggryte | 450 | Matvaretabellen |
| Fiskegrateng | 275 | Matvaretabellen |
| Grøt | 350 | Matvaretabellen |
| Omelett | 125 | Matvaretabellen |
| Stekt kjøtt, kylling, laks, kjøttkaker, fiskekaker | 150 | Matvaretabellen |
| Hvit fisk | 200 | Matvaretabellen |
| Kokt potet / potetmos | 170 / 200 | Matvaretabellen |
| Kokt ris / pasta / nudler | 160 / 195 / 180 | Matvaretabellen |
| Gresk salat / ratatouille | 135 / 130 | Matvaretabellen |
| Grønnsaker som tilbehør | 100 | Helsedirektoratets porsjon [N] |
| Brød | 80 (to skiver) | Skivevekt fra Matvaretabellen, antall er [K] |
| Saus / dressing | 75 / 25 | Matvaretabellen |
| Mousse og pudding / is / smuldrepai og gulrotkake | 140 / 95 / 80 | Matvaretabellen |

Til simuleringen er dette samlet i fire grupper. Grensene er [M]:

| Hva retten er | Lav | Vanlig | Høy | Hvorfor |
|---|---:|---:|---:|---|
| Selvstendig | 300 | 450 | 600 | Fra én porsjon pastarett til den tyngste ferdigmiddagen (590 g). Elggryte med potet (620 g) er så vidt over |
| Trenger tilbehør | 150 | 300 | 450 | Fra et stykke fisk eller kjøtt til en stor gryte |
| Tilbehør | 25 | 150 | 200 | Fra dressing til potetmos |
| Annet | 40 | 100 | 350 | Fra en bakst til en tallerken suppe som forrett |

**Bruk tabellen per type når retten passer der,** med ±50 % som spenn [M]. Gruppene er grove. En omelett på 125 g er ikke for liten selv om den er under 300 g.
Hoveddelens andel av energien i måltidet settes til 0,55, medianen av de 15 tallerkenene i del 2, med 0,45–0,70 som spenn [M].

**Volum** brukes ikke som eget mål. For supper og gryter følger det vekten, og for salat og bakst er vekten sikrere.

## 4. Fra rå til ferdig vekt

Utledet av Matvaretabellens porsjoner for samme vare rå og tilberedt.

| Vare | Rå → ferdig porsjon | Faktor | Kontroll med energi per 100 g |
|---|---|---:|---:|
| Pasta | 75 → 195 g | 2,6 | 2,6 |
| Ris | 55 → 160 g | 2,9 | 3,1 |
| Grønne linser | 85 → 215 g | 2,5 | 2,7 |
| Bulgur | 75 → 225 g | 3,0 | 3,2 |
| Couscous / quinoa | 75 → 190 / 185 g | 2,5 | 2,5 |
| Tørre kikerter | ingen porsjon | 2,5 | 2,6 |
| Laks | 175 → 150 g | 0,86 | – |
| Hvit fisk | 270 → 200 g | 0,74 | – |
| Kyllingfilet | 195 → 150 g | 0,77 | – |
| Biff og svinefilet | 200 → 150 g | 0,75 | – |

Porsjonene er avrundet, så faktorene er usikre med rundt 10 %. For gryter, supper og sauser finnes ingen felles faktor, for det avhenger av
kokekar, lokk og tid. Der oppgis ferdig vekt som et spenn, eller utelates. Ferdig vekt skal aldri brukes i næring, pris eller skår.

## 5. Tre porsjonsbegreper

| Begrep | Hva det er | Lagres | Endres når |
|---|---|---|---|
| Kildeporsjon | Det kilden sier, med ordlyd, lenke og om det er personer eller enheter | Ja | Aldri, bare ved lesefeil |
| Standardporsjon | Hvor mange voksenporsjoner hele oppskriften gir i appen, med begrunnelse | Ja, som ett heltall | Oppskriften, tallgrunnlaget eller vurderingen endres vesentlig |
| Personlig porsjon | Det brukeren vil lage eller spise | Nei, regnes ut. Bare brukerens eget mål lagres | Brukeren endrer målet |

- **Antall porsjoner og antall enheter er to ting.** «12 pannekaker» er et utbytte og «3 personer» er porsjoner. Lagre begge når kilden
  oppgir dem. Er én enhet en naturlig porsjon, som et stykke kake, kan tallene være like.
- **Mengdene i oppskriften endres ikke** når standardporsjonen gjør det. Hele oppskriften er den samme, og bare delingen endres.
- **Ferdig vekt er en opplysning med spenn** og hører til begrunnelsen. Den vises ikke for brukeren.
- **Et personlig kcal-mål må gjelde det samme som referansen.** Er målet 600 kcal for et måltid, bør frikadeller skaleres til sin del av
  måltidet, ikke til 600 kcal kjøttkaker. I dag skaleres retten alene. Dette bør avklares før menymotoren bruker målet.
- **Retten har én standardporsjon,** også når den passer til flere måltider. Den vurderes mot hovedmåltidet: middag foran lunsj, frokost og
  kveldsmat for hovedretter. Et antall som passer til flere av måltidene, foretrekkes. Mindre porsjoner til lunsj er en personlig porsjon.

## 6. Måltidets fullstendighet

Serveringsrollene dekker det meste:

| Roller på oppskriften | Hva retten er | Utledes? |
|---|---|---|
| Har rollen hovedrett | Selvstendig eller trenger tilbehør | **Nei, må vurderes** |
| Tilbehør, uten hovedrett | Tilbehør | Ja |
| Bare forrett, smårett, dessert eller snacks | Annet | Ja |

**Anbefaling:** ett felt på hovedretter med måltidene retten er et helt måltid til alene, for eksempel `completeFor: ["lunsj"]`. Tomt betyr
at den trenger tilbehør, og manglende verdi at den ikke er vurdert. Feltet erstatter «helt måltid alene» (`completeMeal`) i menyplanen, så vi ikke får to felt
for det samme. Et ja eller nei holder ikke: en frittata er lunsj alene, men ikke middag.

**Slik vurderes det** [K]. Spør om retten vanligvis serveres alene til dette måltidet, i matkulturen den kommer fra eller på et norsk
bord. Kilden veier tyngst. Er den taus, se etter noe mettende (potet, ris, pasta, brød eller mye belgvekster) og en hoveddel.

- **Ikke bruk kcal per porsjon.** Den følger av porsjonstallet vi skal vurdere, så det blir en sirkel.
- **Ikke bruk ernæringskvalitet.** Spagetti med laks og fløtesaus er et helt måltid selv om den mangler grønnsaker. Protein,
  grønnsaker og fiber regnes ut for seg, og menymotoren kan stille krav til dem.
- De 16 vurderingene av `completeMeal` i [prøvepartiet](../../product/menyopplysninger-provepartiet.json) og
  [de tolv middagene](../../product/menyopplysninger-tolv-middager.json) blander alle tre spørsmålene. De må vurderes på nytt, ikke kopieres.

**Tilbehøret** oppgis som matvare, gram per person og om kilden nevner det. Det teller ikke i rettens egen næring, pris eller skår. I et
sammensatt måltid regnes hver del én gang, og ris som alt står i ingredienslisten, legges ikke til på nytt.
Tilbehøret må lagres på retten. Det trengs for å trekke det fra måltidets energi, for å skalere hele måltidet mot et kcal-mål og for å
vise hva retten passer med. Energien regnes ut fra matvaren og skrives ikke inn for hånd.

**Hovedmåltidet** utledes: er retten merket med flere måltider, brukes det med høyest referanse. Det gir samme svar som vurderingen for alle
hovedrettene i utredningen. Kan ikke det være riktig for en ny rett, må agenten velge et annet og begrunne det.

**Typevekten** er en rad i tabellen i del 3. Rettstypen kan foreslå raden for suppe, pastarett, salat og saus, men agenten må velge den: falafel,
omelett og kjøttkaker har ingen rettstype i dag, og «ovnsrett» sier ikke hva retten veier. Uten rad brukes gruppen retten hører til.

## 7. Beslutningsregler for standardporsjonen

Gå gjennom reglene i rekkefølge og stopp når porsjonstallet er bestemt.

1. **Rett feil først.** Enheter, tørr eller kokt vare, avrent vekt, manglende linjer og enheter lest som personer. Er under 90 % av
   energien dekket, settes ingen ny standardporsjon på energien.
2. **Finn hva retten er:** hovedmåltid, og om den er et helt måltid.
3. **Finn intervallet.** Helt måltid: måltidets kcal. Trenger tilbehør: måltidets kcal minus kjent tilbehør, ellers 0,45 × nedre og 0,70 × øvre grense
   (middag: ca. 180–560 kcal). Tilbehør og annet: bare gram. Regelen for vannrik mat i del 2 gjelder hele måltider.
   Tilbehøret trekkes fra måltidets energi bare når alt det mettende (ris, poteter, brød) er med, enten i retten eller som tilbehør.
4. **Behold kildens antall når både energi og vekt er innenfor.** Ikke flytt en porsjon bare for å komme nærmere midten.
5. **Ellers velges det hele antallet nærmest kildens som er innenfor begge.** Er kildens antall vårt eget anslag, er det ikke noe å bevare. Da
   velges et antall som passer med hele enheter (egg, fileter, bokser) og ligger godt innenfor.
6. **Finnes det ikke, går de øvre grensene foran de nedre.** Vannrik mat får da være energifattig, og energitett mat får være liten. Det
   trengs ingen egen grense for energitetthet. Avviket får et begrunnet unntak.
7. **Kan ikke retten deles fornuftig,** beholdes kildens antall med unntak.

**Eksempler på regel 6.** Grønnsaksuppen har 46 kcal og ca. 310 g råvarer per porsjon. Vekten er som en vanlig tallerken suppe, og den er
forrett, så den beholdes. Å gi den 600 kcal ville krevd 4 kg per person. Gulrotsuppen ville krevd 1,7 kg.

### Hvem avgjør hva

| Situasjon | Avgjøres av |
|---|---|
| Antall innenfor intervallene, eller endring på høyst én porsjon | Agenten alene, med én setnings begrunnelse |
| Større endring, unntak eller endring av hovedmåltid | Agenten, med uavhengig faglig kontroll |
| Flere retter får samme type unntak | Koordinatoren vurderer om typetabellen mangler en rad |
| Referanser, intervaller eller regelrekkefølgen | Peder, som metodeendring |

Usikkerhet registreres som lav, middels eller høy og stopper ikke arbeidet. Ved tvil beholdes kildens antall.

## 8. Permanent kvalitetssikring

**Stopper publisering,** fordi noe er galt eller mangler:

- porsjonsantallet mangler, er null eller har ikke et registrert grunnlag
- antall enheter er brukt som antall personer uten at det er vurdert
- en kjent datafeil på retten er åpen
- en hovedrett mangler vurdering av om den er et helt måltid
- porsjonen er utenfor intervallet uten et begrunnet unntak

**Gir bare en vurdering:**

- energi eller ferdig vekt utenfor intervallet
- en enkelt råvare over ca. 1,5 ganger vanlig porsjon: tørr pasta over 110 g, tørr ris over 85 g, rå hvit fisk over 400 g, rå laks over
  260 g, rått kjøtt eller kylling over 300 g
- porsjonsantallet er anslått av oss, eller kilden oppgir et intervall
- enhet eller tilstand kan være misforstått. Dette er feilene revisjonen faktisk fant:
  - gram som er likt milliliter, for eksempel ½ kopp ris som 120 g
  - «large» eller «small» uten egen vekt, eller en stykkvekt fra et annet land enn kilden
  - tørr vare regnet som kokt eller omvendt, og skrelt vare uten spiselig andel

At avviket stopper publisering uten begrunnet unntak, betyr at det må være **vurdert**, ikke at det må rettes.

**Når det gjøres.** Ved registrering regner koden ut kontrollene, og agenten vurderer bare rettene som slår ut. Ved revisjon vurderes
porsjonen på nytt når hovedingredienser, mengder eller servering endres. Når nærings- eller vektdata endres, regnes alle berørte retter på nytt,
men en sak lages bare når retten krysser en grense eller energien endres mer enn 15 %. Et godkjent unntak gir ikke ny sak før det skjer.

**Belastning.** Blant de 20 synlige hovedrettene til middag ligger fire utenfor 180–800 kcal, det bredeste spennet vi godtar: ris med
svarte bønner (157), lasagne (891), ris med tofu (1216) og spagetti med laks (1309). Vurderingen av fullstendighet kan gi noen flere.
De fleste nye retter vil derfor passere uten arbeid utover de tre opplysningene i del 6 og én setning.

## 9. Vurdering av modellene

Den faglige vurderingen av modell A–E står i [modellvurdering.md](modellvurdering.md).
