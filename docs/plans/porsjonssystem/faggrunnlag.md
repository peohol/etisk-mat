# Faglig grunnlag for standardporsjoner

31. desember 2026 · Etisk mat Kunnskap · Status: utredning, ikke vedtatt metode

Del av utredningen av porsjonssystemet. Tallene per oppskrift står i `vurdering.json` og `uttrekk.json`.
Hver verdi er merket med hva slags kunnskap den bygger på:

- **[E] Empirisk:** hva folk faktisk spiser.
- **[N] Normativ:** anbefaling eller planleggingstall fra en fagmyndighet.
- **[K] Konvensjon:** vanlig praksis på kjøkkenet og ved bordet.
- **[M] Modellvalg:** vårt eget valg. Kan endres uten at noen kilde tar feil.

## Kort svar

1. **Referansene på 400, 500 og 600 kcal for frokost, lunsj og middag kan beholdes.** 600 kcal til middag ligger mellom en vanlig
   norsk middagstallerken (350–590 kcal) og 30 % av appens dagsreferanse (675 kcal).
2. **Energi alene kan ikke bestemme porsjonen.** Skulle grønnsaksuppen gitt 600 kcal, måtte porsjonen vært på 4 kg.
   Vekten på ferdig mat må telle like mye, og ingen av delene skal rette noe automatisk.
3. **En middagsrett er ofte ikke et helt måltid.** Hoveddelen står for rundt 55 % av energien på tallerkenen. Uten det
   skillet ser vanlige retter med kjøtt og fisk feilaktig for små ut.
4. **Det finnes gode norske porsjonsvekter i en kilde vi alt bruker.** Matvaretabellen oppgir gram per porsjon for 560 matvarer og retter.
5. **Bare ett nytt fagfelt trengs på en oppskrift:** hvilke måltider hovedretten er et helt måltid til alene. Resten kan
   utledes av kategoriene vi har.

## 1. Kilder

| Kilde | Type | Brukt til | Lest |
|---|---|---|---|
| [Matvaretabellen](https://www.matvaretabellen.no/) (Mattilsynet), porsjonsvekter i [foods.json](https://www.matvaretabellen.no/api/nb/foods.json) | [E] | Gram per porsjon, energi, utbytte | Direkte, 31.12.2026 |
| [Mål, vekt og porsjonsstørrelser for matvarer](https://www.mattilsynet.no/mat-og-drikke/matvaretabellen/mal-vekt-og-porsjonsstorleikar) (Mattilsynet, UiO og Helsedirektoratet, 2015) | [E] | Hva porsjonsvektene bygger på | Omtalen direkte. Heftet bare i søkeutdrag |
| [Norkost 4](https://www.helsedirektoratet.no/rapporter/norkost-4/resultater/inntak-av-energi-og-naeringsstoffer) (Helsedirektoratet), 1964 voksne | [E] | Faktisk energiinntak per dag | Direkte (API) |
| Norkost 3 (2010–11), i [Myhre m.fl.](https://doi.org/10.1017/S1368980014002481) | [E] | Andel av energien per måltid | Bare søkeutdrag |
| [Referanseverdier for energi](https://www.helsedirektoratet.no/rapporter/referanseverdier-for-energi-og-naeringsstoffer/anbefalinger-om-energi-og-naeringsstoffer-ved-planlegging-av-kosthold/energiinntak) (Helsedirektoratet, bygger på NNR 2023) | [N] | Energibehov for voksne | Direkte (API) |
| [Mat og måltider i skolen](https://www.helsedirektoratet.no/retningslinjer/mat-og-maltider-i-skolen/del-3-mat-og-maltider-i-videregaende-skole/mat-og-drikketilbudet-bor-bygge-pa-helsedirektoratets-kostrad) (Helsedirektoratet) | [N] | Fordeling av energi på måltider | Direkte (API) |
| [Mål, vægt og portionsstørrelser](https://backend.orbit.dtu.dk/ws/portalfiles/portal/54035130/maal_vaegt_portionsstoerrelser_marts_13.pdf) og [kostråd til professionelle køkkener](https://www.food.dtu.dk/english/-/media/institutter/foedevareinstituttet/publikationer/pub-2022/notat-om-fagligt-grundlag-for-kostraad-til-professionelle-koekkener.pdf) (DTU) | [E], [N] | Nordisk kontroll | Bare søkeutdrag |
| [400-600-600](https://www.gov.uk/government/news/behind-the-headlines-calorie-guidelines-remain-unchanged) (Public Health England, 2017) | [N] | Internasjonal kontroll | Bare søkeutdrag |

Verdier fra kilder vi bare har sett i søkeutdrag, er brukt som støtte. Ingen av våre tall hviler på dem alene. Selve NNR 2023
og heftet fra 2015 er ikke lest i sin helhet, fordi nettstedene er sperret i arbeidsmiljøet.

**Svakheter.** Porsjonsvektene er gjennomsnitt for voksne og bygger på Norkost 3 og kokebøker. De er over ti år gamle, og folk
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
| Appens dagsreferanse ([reference-intake 1.0.0](../../scoring/reference-intake-1.0.0.md)) [M] | 2250 |

### Hvordan dagen fordeles

| Måltid | Skoleretningslinjen [N] | av 2250 kcal | Norkost 3 [E] | Forslag [M] | Kontrollintervall [M] |
|---|---:|---:|---:|---:|---:|
| Frokost | 20 % | 450 | ca. 21 % | **400** | 250–550 |
| Lunsj | 25 % | 563 | ca. 32 % | **500** | 350–700 |
| Middag | 30 % | 675 | ca. 40 % | **600** | 400–800 |
| Kveldsmat | 10 % | 225 | – | **250** | 150–450 |
| Mellommåltid | 15 % | 338 | ca. 11 % | **200** | 100–350 |

Prosentene fra Norkost 3 summerer til mer enn 100, trolig fordi hvert måltid er regnet blant dem som spiste det. De omfatter også drikke og
dessert og er derfor høyere enn det en oppskrift skal dekke.

### Kontroll mot vanlige tallerkener

Satt sammen av Matvaretabellens porsjoner: hoveddel, potet 170 g, ris 160 g eller brød 80 g, og i flere av dem gulrot 100 g og
saus 75 g. Sammensetningen er vårt valg [K]. Drikke, smør og dessert er ikke med.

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

Tre ferdigmiddager i samme tabell veier 490–590 g og har 466, 514 og 779 kcal. DTU oppgir ifølge søkeutdraget 2000–2400 kJ
(ca. 480–570 kcal) per varmrett til voksne.

### Vurdering av arbeidshypotesene

- **Middag 600 (400–800): beholdes.** Vanlige tallerkener ligger under og dagsreferansen over. 400 fanger de letteste, og 800
  dekker den tyngste ferdigmiddagen. 600 er også 30 % av 2000 kcal, energinivået på matvareetiketter.
- **Lunsj 500 og frokost 400: beholdes.** De er 25 og 20 % av 2000 kcal. En porsjon havregrøt med melk (350 g) har 262 kcal,
  så nedre grense på 250 passer.
- **Mellommåltid 200: beholdes, men øvre grense settes til 350.** Et vanlig kakestykke på 80 g har rundt 200–350 kcal.
- **Kveldsmat manglet.** Kategorien finnes i appen og trenger egne tall. 250 er nær 10 % av dagen og en porsjon grøt.
- **Valget er lite følsomt.** Med 650 i stedet for 600 kcal får 6 av 20 hovedretter til middag ett helt porsjonstall mindre når
  hver rett regnes som et helt måltid. De andre er uendret.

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
| Selvstendig | 300 | 450 | 600 | Fra én porsjon pastarett til den tyngste ferdigmiddagen (590 g) |
| Trenger tilbehør | 150 | 300 | 450 | Fra et stykke fisk eller kjøtt til en stor gryte |
| Tilbehør | 25 | 150 | 200 | Fra dressing til potetmos |
| Annet | 40 | 100 | 350 | Fra en bakst til en tallerken suppe som forrett |

**Bruk tabellen per type når retten passer der.** Gruppene er grove. En omelett på 125 g er ikke for liten selv om den er under 300 g.
Hoveddelens andel av energien i måltidet settes til 0,55, med 0,45–0,70 som vanlig spenn, etter tabellen i del 2.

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

## 7. Beslutningsregler for standardporsjonen

Gå gjennom reglene i rekkefølge og stopp når porsjonstallet er bestemt.

1. **Rett feil først.** Enheter, tørr eller kokt vare, avrent vekt, manglende linjer og enheter lest som personer. Er under 90 % av
   energien dekket, settes ingen ny standardporsjon på energien.
2. **Finn hva retten er:** hovedmåltid, og om den er et helt måltid.
3. **Finn intervallet.** Helt måltid: måltidets kcal. Trenger tilbehør: måltidets kcal minus kjent tilbehør, ellers 0,45 × nedre og 0,70 × øvre grense
   (middag: ca. 180–560 kcal). Tilbehør og annet: bare gram.
4. **Behold kildens antall når både energi og vekt er innenfor.** Ikke flytt en porsjon bare for å komme nærmere midten.
5. **Ellers velges nærmeste hele antall som er innenfor begge.** Er det flere, velges det som passer med hele enheter (egg, fileter, bokser).
6. **Finnes det ikke, avgjør energitettheten.** For vannrik mat gjelder øvre grense for vekt, og retten får være energifattig. For energitett
   mat gjelder øvre grense for energi, og retten får være liten. Begge får et begrunnet unntak.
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

At avviket stopper publisering uten begrunnet unntak, betyr at det må være **vurdert**, ikke at det må rettes.

**Når det gjøres.** Ved registrering regner koden ut kontrollene, og agenten vurderer bare rettene som slår ut. Ved revisjon vurderes
porsjonen på nytt når hovedingredienser, mengder eller servering endres. Når nærings- eller vektdata endres, regnes alle berørte retter på nytt,
men en sak lages bare når retten krysser en grense eller energien endres mer enn 15 %. Et godkjent unntak gir ikke ny sak før det skjer.

**Belastning.** Blant de 20 synlige hovedrettene til middag ligger fire utenfor 180–800 kcal, det bredeste spennet vi godtar: ris med
svarte bønner (157), lasagne (891), ris med tofu (1216) og spagetti med laks (1309). Vurderingen av fullstendighet kan gi noen flere.
De fleste nye retter vil derfor passere uten arbeid utover ett felt og én setning.

## 9. Foreløpig faglig syn på modellene

Endelig vurdering kommer når simuleringen er kjørt.

- **A og B** beholder forskjeller som ikke sier noe om maten, men om kildens vaner. B er likevel et nødvendig første steg.
- **C frarådes.** Den gir urimelig store porsjoner av supper og grønnsaksretter, og gir energitett mat en fordel i pris per porsjon.
- **D** er bedre, men vurderer kjøtt og fisk uten tilbehør som for små måltider.
- **E** svarer best på det faglige problemet. Risikoen er mer skjønn. Derfor er kildens antall utgangspunktet, og bare avvik vurderes.
