# Pakninger, spiselig andel og svinn: faglig prøvegrunnlag

27. desember 2026 · Del B av [#836](https://github.com/peohol/etisk-mat/issues/836) · Status: utredning, ikke vedtatt metode

Grunnlag for etappe 4 i [planen for måltidsplanlegging](../plans/maltidsplanlegging-og-bruker-mcp.md). Ingen tall
herfra er lagt i databasen. Holdbarhet står i [del A](holdbarhet-og-oppbevaring.md).

## Kort svar

- Prisgrunnlaget vi har, holder til å regne ut rester for én valgt pakning. Det sier ikke hvilke andre
  pakninger som finnes.
- Det som blir igjen av en pakke, må regnes i **spiselig vekt**. Skall, stein og lake er aldri matsvinn.
- Innkjøpspris og verdien av det som spises, er to ulike tall. Appen viser bare det siste i dag.
- En rest er ikke svinn. Den er i fare for å bli det når ingen planlagt rett bruker den innen brukstiden.

## Fire mengder som må holdes fra hverandre

| Mengde | Hva det er | Eksempel | Matsvinn? |
|---|---|---|---|
| Uspiselig del | Skall, stein, skrell, bein | 54 % av en hel vannmelon | Nei |
| Avrenning | Lake eller vann varen ligger i | 100 g av en pakke mozzarella på 225 g | Nei |
| Rest | Spiselig mat som ikke er brukt ennå | 50 g mozzarella | Nei, ikke ennå |
| Kastet spiselig mat | Rest brukeren sier er kastet | 50 g mozzarella i søpla | Ja |

Den norske bransjeavtalen fra 2017 regner matsvinn som de **nyttbare** delene av mat produsert for mennesker som kastes eller tas
ut av matkjeden til andre formål enn menneskemat (B4). Mattilsynet ber også forbrukere skille etende fra uetende deler (B3).
Grensen er ikke alltid skarp: brokkolistilk og potetskall kan spises. Vi følger andelen i Matvaretabellen, slik
prisene gjør, og kaller resten «ikke regnet som spiselig».

**Vekttap ved koking er heller ikke svinn.** Rester av ferdig mat telles derfor i porsjoner, ikke i gram råvare.

## Eksempler på pakninger og løssalg

Priser fra Kassalapp 26.12.2026, hentet 27.12.2026. Spiselig andel fra Matvaretabellen.

| Vare | Salgsform | Pakning | Pris | Spiselig andel av varen | Spiselig i pakningen |
|---|---|---:|---:|---:|---:|
| Spinat, fersk (Grønn&frisk) | pose | 200 g | 36,90 kr | uavklart, se under | 140–200 g |
| Babyspinat, fersk (Grønn&frisk) | pose | 65 g | 24,90 kr | uavklart, se under | 46–65 g |
| Spinat, frossen (Eldorado) | pose | 450 g | 14,90 kr | 100 % | 450 g |
| Yoghurt naturell (Tine) | beger | 500 g | 23,90 kr | 100 % | 500 g |
| Yoghurt naturell (Tine) | beger | 850 g | 33,90 kr | 100 % | 850 g |
| Bulgur (Jasmin) | pose | 500 g | 31,90 kr | 100 % | 500 g |
| Dill | pakke | 40 g | 34,90 kr | 90 % | 36 g |
| Mozzarella i lake (Tine) | pose | 225 g, 125 g avrent | 33,50 kr | 100 % av avrent | 125 g |
| Avokado | nett | 700 g | 49,90 kr | 74 % | 518 g |
| Vannmelon | hel, prises per kilo | ca. 4 kg | 131,60 kr | 46 % | ca. 1840 g |
| Tomat | løssalg per stk | ca. 100 g | 5,99 kr | 100 % | ca. 100 g |

**Ferske spinatblader er et hull.** Matvaretabellen oppgir 70 % spiselig for «Spinat, rå». Tallet er hentet fra en
dansk database, og vi vet ikke om det gjelder hele planter med stilk eller vaskede blader i pose. Vasket babyspinat
kan trolig spises helt, men det er en vurdering, ikke et funn. Frem til det er avklart, regnes begge ytterpunktene.

## Hva datagrunnlaget dekker i dag

| Behov | Status |
|---|---|
| Pakningsvekt, avrent vekt, hel eller renset vare | Finnes for varen prisen bygger på |
| Spiselig andel | Finnes for 2047 matvarer i Matvaretabellen |
| Flere pakningsstørrelser av samme vare | Mangler. Søket finner dem, men bare én hovedvare lagres |
| Løssalg eller fast pakning | Mangler. «Paprika 180 g» er ett stykk, «gulrot 1000 g» er en pose |
| Minste mengde som kan kjøpes | Mangler. Kan ikke leses av at prisen er per kilo |
| Fersk og frossen vare hver for seg | Mangler for spinat |

Kassalapp er bare godkjent som priskilde. Pakningsvekten brukes allerede i prisberegningen, og den samme bruken
trengs her. Gratis tilgang gjelder ikke-kommersiell bruk.

## Regler for beregningen

1. **Behov og beholdning regnes i spiselig vekt.** Det brukeren kjøper, regnes i butikkvekt.
   Butikkvekt = spiselig vekt ÷ spiselig andel.
2. **Kjøpet rundes opp til hele kjøpsenheter.** Kjøpsenheten er en pakning, et stykk eller fri vekt. Bare fri vekt
   rundes ikke. **Pris per kilo betyr ikke fri vekt:** en hel vannmelon prises per kilo, men kjøpes som ett stykk.
   Er kjøpsenheten ukjent, er resten også ukjent.
3. **Rest = kjøpt spiselig vekt − brukt spiselig vekt.** Lake og uspiselig del er trukket fra før dette.
4. **To priser vises hver for seg:** det handlingen koster, og verdien av det som spises. Forskjellen er verdien av
   resten. Den er først tapt når resten kastes.
5. **Lavest kilopris er ikke lavest svinn.** Vis begge når pakningene gir ulikt svar.
6. **Ukjent forblir ukjent.** Mangler pakning, kjøpsenhet, avrent vekt eller spiselig andel, vises behovet uten beregnet rest.
7. **Stykkvekter er omtrentlige.** Rester av løsvarer vises rundt («ca. 50 g»), ikke på grammet.

## Regneeksempler

Regnet for hånd med prisene over. «Spist» er verdien av det som brukes i rettene.

| # | Behov, spiselig vekt | Kjøp | Rest | Uspiselig eller lake | Kasse | Spist | Verdi av rest |
|---|---|---|---:|---:|---:|---:|---:|
| 1 | 200 g spinat, pose der alt kan spises | 1 × 200 g | 0 g | 0 g | 36,90 | 36,90 | 0,00 |
| 2 | 200 g spinat, samme pose med 70 % spiselig | 2 × 200 g | 80 g | 120 g | 73,80 | 52,71 | 21,09 |
| 3 | 200 g mozzarella | 2 × 225 g | 50 g | 200 g | 67,00 | 53,60 | 13,40 |
| 4 | 200 g vannmelon | 1 × 4 kg | 1640 g | 2160 g | 131,60 | 14,30 | 117,30 |
| 5 | 10 g dill | 1 × 40 g | 26 g | 4 g | 34,90 | 9,69 | 25,21 |
| 6 | 300 g yoghurt, lite beger | 1 × 500 g | 200 g | 0 g | 23,90 | 14,34 | 9,56 |
| 7 | 300 g yoghurt, stort beger | 1 × 850 g | 550 g | 0 g | 33,90 | 11,96 | 21,94 |
| 8 | 250 g tomat, løssalg | 3 stk à 100 g | ca. 50 g | 0 g | 17,97 | 14,98 | 3,00 |

Utregning av nummer 2: 200 ÷ 0,70 = 286 g i butikkvekt, altså to poser. 2 × 200 × 0,70 = 280 g spiselig, og
280 − 200 = 80 g. Spist: 200 ÷ 0,70 × 36,90 ÷ 200 = 52,71 kr.

Nummer 1 og 2 er planens egen regneprøve: 50 g hjemme og behov for 75, 50 og 125 g gir 200 g å kjøpe. **Prøven går bare opp
når alt i posen kan spises.** Er varen merket som hel, trengs to poser. Testen må derfor oppgi hel eller renset.

Nummer 6 og 7: det store begeret er billigst per kilo (39,88 mot 47,80 kr), men gir 350 g mer til overs. Det lønner
seg bare hvis resten brukes.

**Avrunding:** summene kan avvike med ett øre.

### Porsjoner og reservasjon

| # | Situasjon | Riktig svar |
|---|---|---|
| 9 | Seks porsjoner lages mandag, og 3 spises mandag og 3 onsdag | Råvarene trekkes fra én gang, mandag. Onsdag brukes 3 ferdige porsjoner, ingen råvarer |
| 10 | To retter trenger 75 og 50 g, og det finnes 100 g | Første rett får 75 g, neste 25 g. Mangler 25 g. De samme grammene kan ikke dekke begge |
| 11 | Beholdningen er «har hjemme» uten mengde | «Sjekk mengden». Den regnes verken som nok eller som 0 |
| 12 | Rest på 26 g dill uten en rett som bruker den | «I fare for svinn». Ikke «26 g kastet» |

## Kilder

| Kode | Kilde | Brukt til |
|---|---|---|
| B1 | Kassalapp via prissøket, 27.12.2026 | pakninger og priser |
| B2 | Matvaretabellen, feltet for spiselig del | spiselig andel |
| B3 | Mattilsynet, [Slik kan du redusere matsvinnet](https://www.mattilsynet.no/mat-og-drikke/forbrukere/slik-kan-du-redusere-matsvinnet-i-hjemmet-ditt) (15.8.2024), lest i original | etende og uetende deler |
| B4 | [Utredning av behov for matkastelov](https://www.regjeringen.no/contentassets/b8179c0b858f46d198a68cebfc873e0b/utredning-av-behov-for-matkastelov-23102017.pdf) (2017), som siterer bransjeavtalen. Lest i original. En ny definisjon ble foreslått i 2023, og vi vet ikke om den er vedtatt | definisjon av matsvinn |
| B5 | Matvett, [Tall og fakta](https://www.matvett.no/tall-og-fakta), lest i original | svinn i husholdninger |

Husholdningene sto for 190 022 tonn matsvinn i 2024, omtrent halvparten av alt kartlagt svinn (B5). Tallet sier noe
om landet, ikke om én brukers rest, og skal ikke gjøres om til en sannsynlighet for svinn.

## Til Dev og Peder

- **Dev, etappe 4:** Lagre flere pakninger per ingrediens, med kjøpsenhet (fast pakning, stykk, fri vekt),
  prisgrunnlag (per pakning, stykk eller kilo) og vareform (fersk, frossen, tørr). Kjøpsenhet og prisgrunnlag er to
  felter. [#665](https://github.com/peohol/etisk-mat/issues/665) bør løses først, fordi søk
  og lagring kan gi ulik pakningsstørrelse.
- **Kunnskap:** Avklare spiselig andel for fersk spinat i pose.
- **Peder:** Ingen valg i denne delen.
