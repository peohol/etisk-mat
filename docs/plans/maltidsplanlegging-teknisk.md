# Teknisk plan for måltidsplanlegging, matlaging og innsikt

27. desember 2026 · Eier: Dev · Bestilt av Peder 27.12.2026 ([#835](https://github.com/peohol/etisk-mat/issues/835))

**Status:** Leveranse 1, «Dagens middag», ble bestilt 28.12.2026 og er bygget. [ADR 20261228-fsa4](../adr/20261228-fsa4-maltidskalenderen-skiller-planlagt-fra-laget.md) sier hva som lagres, og hvor det avviker fra del 3. Leveranse 2, «Hverdagen endrer seg», ble bestilt samme dag og er bygget i tre deler: flytt, bytt og lås ([ADR 20261228-estf](../adr/20261228-estf-retter-i-maltidskalenderen-kan-flyttes-byttes-og-lases.md)), porsjoner og rester ([ADR 20261228-bhmh](../adr/20261228-bhmh-rester-i-kalenderen-regnes-ut-fra-det-som-er-laget-og-spist.md)), og valgfri statistikk og «Ikke foreslå igjen» ([ADR 20261228-v524](../adr/20261228-v524-egne-notater-etter-matlagingen-er-private-og-valgfrie.md)). Leveranse 3, handlelista, ble bestilt 31.12.2026. Den er bygget ([ADR 20261231-6yxe](../adr/20261231-6yxe-handlelista-regnes-ut-fra-kalenderen-og-kryssene-folger-rett.md), som også sier hvor den avviker fra planen). Resten ble bestilt fortløpende 01.01.2027. Leveranse 4 er bygget: feltene, verktøyene, visningen og samlet «Gjør synlig» ([ADR 20270101-jzmf](../adr/20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md)).

| Dokument | Eier | Svarer på |
| --- | --- | --- |
| [Produktplanen](maltidsplanlegging-og-bruker-mcp.md) | Dev | Hva brukeren skal få, og kravene |
| Denne planen | Dev | Hvordan, i hvilken rekkefølge og med hvilken kontroll |
| [Kunnskapsplanen](kunnskapsgrunnlag-menymotor.md) | Kunnskap | Oppskriftsdekning, kriterier, kombinasjoner, tidsanslag og fasit |

## 1. Anbefaling

1. **Bygg hverdagsflyten før menymotoren.** Historikken må uansett finnes før motoren kan variere godt, og en kalender med «Lag nå» og «Ferdig!» gir verdi med dagens oppskrifter.
2. **La appen sette sammen menyen med faste regler og et enkelt søk**, i samme kode for app og MCP. Ingen språkmodell, ingen ny tjeneste. Forsøket i del 5 viser at det tar under ett sekund.
3. **Skill det som er planlagt, laget og spist** i egne tabeller. Rester og statistikk regnes ut og lagres ikke.
4. **Lag hver handling én gang**, med simulering, lagring og angre. Knappene i appen og verktøyene i MCP kaller den samme handlingen.
5. **Bygg innholdet parallelt.** I dag er bare 3 av 21 synlige retter både middag og hovedrett, og ingen av dem har samlet tid. Motoren gir først verdi når Kunnskap har fått frem flere hele middager.

**Bestill først: leveranse 1, «Dagens middag»** (del 9). Den berører ingen skårer, trenger ingen nye fullmakter og venter ikke på Kunnskap.

## 2. Kartlegging

### Gjenbrukes som det er

| Del | Brukes til |
| --- | --- |
| `filterRecipes`, `partitionByExclusions`, allergenreglene | Hvilke retter motoren får velge blant |
| `checkMenu` og `menuPrice` (`packages/domain/src/menuCheck.ts`) | Uavhengig kontroll av hver meny motoren foreslår |
| `shoppingContributions`, `aggregateShoppingList`, `matchRecipesByPantry` | Handleliste og «har hjemme» |
| `recipeScale` | Porsjoner etter antall og ønsket energi i måltidet |
| Kategoriene måltid, serveringsrolle og rettstype | Hva som er en middag |
| Matlagingsmodus med steg, nedtelling, våken skjerm og gjenopptak | Startes fra et planlagt måltid |
| `/api/bruker/mcp` med innlogging, samtykke, bryter og kallgrense ([ADR](../adr/20261227-hk4j-brukerens-egen-ki-agent-far-egen-lesende-tilgang.md)) | Inngangen for brukerens agent |
| Kunnskaps grunnlag for [holdbarhet](../product/holdbarhet-og-oppbevaring.md), [pakninger](../product/pakninger-spiselig-andel-og-svinn.md) og [ernæring](../scoring/proposals/09-ernaeringsdekning-over-tid.md) | Leveranse 10 og 11 |

### Må endres

- **Kalenderutkastet i [#852](https://github.com/peohol/etisk-mat/issues/852).** Behold prinsippene: låste måltider, avvisning av gammel versjon, handledager, avkrysning per handletur og tilgangstestene med to brukere. Selve lagringen må bygges om. Utkastet lagrer en hel uke som ett dokument og skiller ikke planlagt fra laget og spist. Ingenting er slått sammen, så det finnes ingen data å flytte.
- **Tid, vanskelighet, hovedråvare, kjøkken og rest** ligger i `recipe_menu_facts` og settes gjennom agent-API-et ([ADR](../adr/20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md)). Hvilke måltider retten er et helt måltid til, står i `portions.completeFor` (ADR 20270101-h4x4).
- **Agentverktøyene** kan ikke skrive slike opplysninger på en publisert oppskrift, og Peder må gjøre hver rett synlig enkeltvis. (Begge deler løst i leveranse 4.)
- **Matprofilen i MCP** (`get_my_food_profile`) viser hele listen over fravalg. Den trengs ikke for vanlig planlegging, siden appen filtrerer selv.
- **Vedtaket om at Etisk mat ikke setter sammen menyen** (ADR 20261227-hk4j) bygget på at det krevde en egen språkmodell. Det gjør det ikke. ADR-en erstattes på det punktet når motoren bygges.
- **Sletting av konto** går gjennom en håndskrevet tabelliste. En test skal kreve at alle tabeller med bruker-id står der.

### Overflødig

- Lenken der agenten sender en ferdig meny til kalenderen (i #852-utkastet). Appen lager menyen selv.
- `check_menu` som eget MCP-verktøy når agenten kan be appen om en meny. Koden bak beholdes, verktøyet tas ut etter en overgang.
- Egen dra-og-slipp-kode for kalenderen (del 6).

## 3. Datamodell

```mermaid
flowchart LR
  F[Menyforslag<br/>utløper] -->|godkjennes én gang| M[Planlagt måltid<br/>dato, måltid, lås]
  M --> K[Del av måltidet<br/>rolle, porsjoner]
  K -->|lages eller hentes fra| T[Tilberedning<br/>planlagt eller laget]
  T --> S[Spiste porsjoner<br/>antatt eller bekreftet]
  T --> X[Kastede porsjoner]
  T --> V[Vurdering<br/>smak, innsats]
  T --> O[Fryst oppskriftsversjon<br/>delt av alle]
```

| Tabell | Innhold | Regel |
| --- | --- | --- |
| `menu_proposals` | Periode, krav, motorversjon, forslag | Slettes etter 14 dager. Teller aldri som historikk |
| `planned_meals` | Dato, måltidstype, lås, opphav (bruker, forslag, agent), versjon | Fremtiden. Kan endres fritt |
| `planned_meal_items` | Rett, enkel komponent, rester eller fritekst («spiser ute»), rolle, porsjoner | Peker på én tilberedning når det er mat vi lager |
| `preparations` | Rett, oppskriftsversjon, porsjoner, planlagt dag, laget tidspunkt, brukt tid | Når den er laget, endres den bare ved uttrykkelig retting |
| `intakes` | Tilberedning, dato, måltid, porsjoner, antatt eller bekreftet | Teller på dagen maten spises |
| `discards` | Tilberedning, porsjoner, dato | Skilt fra «ikke registrert» |
| `dish_feedback` | Smak, vanskelighet og ønske om gjentakelse for én tilberedning | Privat |
| `dish_blocks` | «Ikke foreslå igjen» | Gjelder til det oppheves. Retten finnes fortsatt i søk |
| `recipe_snapshots` | Ingredienser, næring, pris, klima og skår med formelversjon, med innholdets fingeravtrykk som nøkkel | Uten persondata. Én rad per versjon, ikke per bruker |
| `user_actions` | Hvem som gjorde hva (bruker eller agent), forespørsels-id, hva som trengs for å angre | Samme id to ganger gir samme svar, ikke to endringer |

- **Rester lagres ikke.** Rester = laget − spist − kastet. Da kan tallet aldri komme i utakt.
- **Statistikk lagres ikke.** Den regnes fra historikken til det er målt at det går for tregt.
- **Prøven fra produktplanen:** seks porsjoner laget søndag, tre spist søndag og tre onsdag gir én `preparations`-rad og to `intakes`. Råvarer, pris og tid regnes én gang og fordeles på seks porsjoner.
- **Lagre bare det leveransen trenger.** Tabellene kommer i den leveransen som tar dem i bruk.
- **Tilgang:** radsikkerhet per bruker på alle tabeller unntatt `recipe_snapshots`. Eieren kommer alltid fra innloggingen. Koblingene mellom tabellene inkluderer bruker-id, så ingen kan peke på en annens tilberedning.
- **Én husstand er én konto i første omgang.** Ernæring per person krever en egen avklaring senere (del 10).

**Måltid av flere retter.** Et helt måltid er enten en hovedrett der `portions.completeFor` har måltidet med, eller en kontrollert kombinasjon. `portions.servedWith` sier hva retten ellers spises med. En kombinasjon har deler med rolle og porsjoner, og samlet tid når delene lages sammen. En del kan være en enkel vare uten oppskrift, som brød eller kokte poteter, med gram per person. Underoppskrifter brukes ikke til dette, fordi de er ingredienser i en annen rett.

## 4. Standardvalg og innstillinger

Brukeren skal kunne trykke «Foreslå middager» uten å ha stilt inn noe. Da gjelder: middag, sju dager fra i dag, to porsjoner, lagrede fravalg, ingen gjentakelse i perioden og vedtatt standardvekting.

Alle valg beskrives ett sted i koden (`packages/domain`): navn, forklaring, standard, grenser, hva det henger sammen med og hvordan det angres. Skjemaet i appen, hjelpeteksten, valideringen og svaret i MCP lages av den samme beskrivelsen. Hvert valg er enten et **krav** (brytes aldri) eller et **ønske** (veies). Det gjelder enten denne perioden eller varig.

Hensynene vises som «mindre viktig», «vanlig» og «viktigere», ikke som tall. Skjermbildet viser først bare «Hva er viktigst denne gangen?». Resten ligger under «Flere valg».

## 5. Menymotoren

### Hva vaktfordelingen i Nanomol lærer oss

Lest i [`docs/personal.md`](https://github.com/peohol/nanomol/blob/main/docs/personal.md) § 6.1, [simuleringen](https://github.com/peohol/nanomol/blob/main/docs/personal-simulering.md) og koden for fordelingen.

| Overføres | Slik brukes det her |
| --- | --- |
| Absolutte krav først, så en sum av ønsker med hver sin vekt | Samme oppbygning. Summen kan vises ledd for ledd og brukes til å forklare forslaget |
| Historikk og perioden har hver sin vekt | «Lenge siden sist» og «variert denne uka» veies hver for seg |
| Tak på hvor mye som tas igjen i én plan | En rett man ikke har fått på lenge, skal ikke fylle hele uka |
| Forslag, godkjenning og lagring er atskilt, og et foreldet forslag avvises | Samme fingeravtrykk av alt forslaget bygger på |
| «Fyll hull» endrer minst mulig, «Fordel på nytt» endrer alt | «Bytt denne dagen» og «Foreslå resten på nytt» |
| Samme data gir samme svar | Fast rekkefølge og fast startverdi for tilfeldige valg |
| Uavhengig evaluering, eksakt fasit på små tilfeller og simulering over år | Kontrollopplegget i del 9 |

| Overføres ikke | Hvorfor |
| --- | --- |
| Forventet antall per person | Retter har ingen rett til lik andel. Her synker lysten på gjentakelse med tiden, og smak og fravalg teller |
| At dager kan løses hver for seg | Retter henger sammen gjennom pakninger, rester og handledager |
| Søket uten nye startpunkter | Holder der, men ikke her (under) |

### Metodene, prøvd på oppdiktede data

Forsøket ble kjørt utenfor appen 27.12.2026. Hver rett hadde oppdiktet skår, pris, aktiv tid, hovedråvare, matkultur og 2–4 varer som selges i pakker. Kravene var tidsgrense per dag, en minsteandel vegetar (tre av sju dager) og ingen gjentakelse. Kostnaden var svak skår, pris, likhet mellom dager, nylig historikk og verdien av åpnede pakker som blir til overs.

| Metode | 4 dager, 14 retter: fant beste løsning | Snitt og verste avstand til beste | 7 dager, 50 retter: avstand til beste kjente | Tid, 7 og 14 dager |
| --- | --- | --- | --- | --- |
| Dag for dag (enkel referanse) | 9 av 100 | 11,7 % / 42,6 % | 14,1 % | under 0,02 s |
| Dag for dag, så bytte retter så lenge det hjelper (som Nanomol) | 60 av 100 | 2,3 % / 25,0 % | 8,2 % | under 0,02 s |
| **Det samme fra mange startpunkter** | **100 av 100** | **0 % / 0 %** | **1,4 %, verste 10,4 %** | **0,1 og 0,3 s** |
| Eksakt matematisk løser (HiGHS) | 30 av 30 prøvd | 0 % / 0 % | Ikke ferdig på 30 s, og 4,9 % dårligere enn beste funn i samme kjøring | 30 og 60 s, avbrutt |

- «Beste løsning» i små tilfeller er funnet ved å prøve alle muligheter. For sju dager finnes ingen fasit, bare det beste et femten ganger lengre søk fant. Appen skal derfor si «beste forslag vi fant», aldri «det beste mulige».
- 28 dager og 60 retter tok 0,4–0,7 s med anbefalt metode.
- **Delte varer må vurderes samlet.** Når åpnede pakker talte med, sank verdien av det som ble til overs fra 266 til 83 kr per uke, mens gjennomsnittlig skår sank fra 72,6 til 68,6 (20 oppdiktede uker). Tallene viser at virkningen finnes, ikke hvor stor den blir i virkeligheten.
- Den eksakte løseren ble brukt med en enkel oppsetting av problemet. En bedre oppsetting kan gjøre den raskere. En kraftigere løser (OR-Tools) finnes ikke som JavaScript-pakke og ville krevd en egen tjeneste.

| | Kvalitet | Tid | Kompleksitet | Kan forklares | Drift |
| --- | --- | --- | --- | --- | --- |
| Dag for dag | Svak | Best | Lavest | Godt | Ingen |
| **Mange startpunkter** | **God, ikke bevist best** | **God** | **Lav, egen kode uten avhengigheter** | **Godt, ledd for ledd** | **Ingen ny** |
| Eksakt løser | Best når den blir ferdig | For treg i vanlig størrelse | Middels, 4 MB pakke | Middels | Ingen ny, men mer regnetid |
| Språkmodell | Ujevn, må kontrolleres | Sekunder | Middels | Kan høres riktig ut og være feil | Betaling per forslag |

**Anbefaling:** gjentatt lokalt søk i en egen pakke uten kjennskap til database eller skjerm (`packages/menu-engine`). Den eksakte løseren brukes bare som fasit under utvikling. Ta valget opp igjen hvis avstanden til fasiten på Kunnskaps testmenyer er over 5 % i snitt.

### Slik virker den

1. **Velg ut.** Fravalg, allergener, synlighet, helt måltid og kjente mengder. Det som faller ut fordi en opplysning mangler, telles for seg.
2. **Avgjør om det går.** Et eget, fullstendig søk ser bare på kravene. Svaret er «går», «umulig» eller «rakk ikke å avgjøre». Er det umulig, prøves én og én lettelse på ordentlig, og bare de som hjelper, foreslås.
3. **Søk** med fast startverdi og fast antall runder.
4. **Kontroller** resultatet med `checkMenu`, som ikke er en del av søket.
5. **Forklar** med de leddene som faktisk skilte forslaget fra det nest beste, i kroner, minutter og antall.
6. **Alternativer** vises bare når minst to dager eller ett hensyn er tydelig annerledes.

**Vekting.** Hvert hensyn regnes om til samme skala med faste grenser, ikke etter hvilke retter som er med akkurat nå. Prioriteres helse, miljø eller dyrevelferd, holdes etikkskåren utenfor ([ADR 20261227-6v9h](../adr/20261227-6v9h-ernaering-over-tid-og-bruk-av-skarene-sammen.md)). Forskjeller som er mindre enn usikkerheten, teller ikke. **Standardvektene er et normativt valg for Peder.**

**Variasjon.** Lik rett, hovedråvare, rettstype og matkultur gir et trekk som avtar med avstanden i dager. Samme beregning brukes innen perioden og mot historikken. Lav smaksvurdering øker trekket mye. Rester er gjentakelse brukeren har valgt, og gir ikke trekk. Ukjent hovedråvare eller matkultur gir verken trekk eller fordel.

**Tid.** En bindende grense sammenlignes med øvre ende av tidsintervallet. Ukjent tid består aldri.

## 6. Brukerflaten

**Forsiden** når noe er planlagt: dagens rett med bilde, tid når den er kjent og «Lag nå». Under: de neste måltidene og lenker til kalender og handleliste. Uten plan vises oppskriftene som i dag og ett tilbud, «Planlegg en middag». Ingen tomme felt som må fylles ut.

**Kalenderen** er en loddrett liste over dager på mobil og en uke i bredden på stor skjerm. Hvert måltid har «Lag nå», «Flytt», «Bytt», «Lås» og «Fjern».

**Rekkefølgen kan brytes.** Lages torsdagens rett på tirsdag, bytter appen de to dagene og viser «Byttet med tirsdagens rett · Endre · Angre». Ingen spørsmål først.

**Matlagingen.** «Ferdig!» registrerer retten én gang og viser «Vurder · Rediger · Angre». Porsjonene som var planlagt spist, føres som antatt. Står det igjen porsjoner, vises de som rester de neste dagene. Tid i matlagingsmodus foreslås bare når den er rimelig, og aldri som bekreftet før brukeren har sett den.

**Vurdering** er frivillig og kommer etter maten: smak, om man vil ha retten igjen, og eventuelt tid og vanskelighet. Appen maser ikke.

På skjermen etter «Ferdig!» kan man raskt oppgi tidsbruk, opplevd vanskelighetsgrad og hvor god maten ble, men bare hvis man har valgt å føre slik statistikk (Peder 28.12.2026). Valget er av til man slår det på, og kan slås av igjen. Uten det viser skjermen bare kvitteringen.

**Innsikt** er én kort oppsummering med antall registrerte måltider. Resten åpnes ved behov. Med færre enn ti registrerte måltider i en periode vises ingen utvikling.

### Dra-og-slipp

Prøvd 27.12.2026 i en liten side utenfor appen: reglene fra [Smett](https://github.com/peohol/smett) (`createSmettManager`) sammen med den offisielle React-pakken til dnd-kit 0.5.4. Å dra en rett til en tom dag, å flytte med tastatur og å avbryte virket. Prøven gjaldt bare Chromium med mus og tastatur.

- **Smett egner seg.** Bruk Smetts regler med dnd-kits React-pakke. Smetts ferdige tavle flytter elementer på siden selv og passer ikke med React.
- Det legger til omtrent 126 kB før komprimering. Lastes derfor bare i kalenderen.
- Smett ligger ikke på npm. Pakken må kunne installeres fra en låst versjon i GitHub. Det krever en liten endring i Smett. Meldingene til skjermlesere må oversettes til norsk.
- Dra-løsningen i admin virker bare med peker, med pilknapper ved siden av. Den bør ikke utvides til kalenderen, og kan byttes ut senere som egen sak.
- **Bygget 01.01.2027 med dnd-kit uten Smett**, siden retter ikke har rekkefølge innen en dag ([ADR 20270101-y6fg](../adr/20270101-y6fg-retter-i-kalenderen-kan-dras-til-en-annen-dag.md)).
- «Flytt til …» med trykk og tastatur kommer først og er alltid tilgjengelig. Dra-og-slipp er et tillegg.

## 7. MCP som likeverdig inngang

**Én handling, to innganger.** Hver handling har ett navn, ett skjema og tre trinn: simuler, utfør, angre. Reglene ligger i felles kode. Knappen og MCP-verktøyet er tynne lag over.

| Verktøy | Gjør | Tilgang |
| --- | --- | --- |
| `describe_options` | Forklarer valg, standarder, sammenhenger og hvordan man angrer | Les |
| `get_plan`, `get_history` | Kalender, rester og historikk for en periode | Les, hver sin tillatelse |
| `plan_menu` | Appen lager forslag eller simulerer et bytte. Lagrer ikke i kalenderen | Les |
| `apply_plan` | Legger et bestemt forslag i kalenderen, én gang | Endre plan |
| `change_plan` | Legg til, flytt, bytt, lås, fjern | Endre plan |
| `record_meal` | Laget, spist, rester, kastet, vurdering | Registrere |
| `change_settings` | Varige valg | Endre innstillinger |
| `undo` | Angrer en handling agenten gjorde | Samme som handlingen |

**Bygget 01.01.2027** ([ADR 20270101-djdk](../adr/20270101-djdk-brukerens-ki-agent-kan-endre-kalenderen-nar-brukeren-har-git.md)):
`get_calendar` (plan og historikk), `propose_dinners`, `change_calendar` og `undo_calendar_change`, med én tillatelse for kalenderen.
`record_meal` og `change_settings` er ikke bygget.

- **Simulering lagrer ingenting i planen** og sier det i svaret. Et spørsmål gir aldri en endring.
- **En klar bestilling utføres uten nytt spørsmål.** Svaret sier hva som ble gjort, hva som fulgte med og hvordan det angres. Appen viser det samme, merket med hvilken agent som gjorde det.
- **Skrivetilgang er et eget samtykke.** Dagens tilkoblinger får det ikke automatisk. Brukeren kan slå av hver tillatelse for seg. De redaksjonelle verktøyene holdes helt adskilt, som i dag.
- **«Vi spiser ensformig»** blir slik: les historikk, finn hva som gjentas, simuler mer variasjon med fast fredagspizza, vis forskjellen. Lagre først når brukeren ber om det.
- **Tvetydige ord** løses av appen med Kunnskaps liste over beslektede varer. «Ingen løk» gir løk, rødløk og hvitløk som valg. Appen utvider aldri et fravalg selv.
- Fri tekst fra brukere og oppskrifter merkes som data i svaret, og kan ikke utløse en handling.

## 8. Personlige tilpasninger og personvern

| Steg | Metode | Tas i bruk når |
| --- | --- | --- |
| 0 | Oppskriftens tid og vanskelighet, eller et merket anslag | Fra start |
| 1 | Egen faktor: midtverdien av brukt tid delt på anslaget, trukket mot 1 når det er få målinger | Minst fem egne målinger |
| 2 | Felles intervall per rett fra frivillige bidrag | Nok bidragsytere per rett (grensen avgjøres da) |
| 3 | Modell som deler informasjon mellom brukere og retter | Bare hvis den slår steg 1 og 2 på senere måltider den ikke har sett |

Appen har fire kontoer og ingen vurderinger i dag. Steg 2 og 3 har derfor ikke noe datagrunnlag, og de skal ikke bygges nå. Steg 0 og 1 trenger ingen egen tjeneste. Aktiv tid, totaltid og vanskelighet beregnes hver for seg. Smak er et eget signal til motoren og påvirker aldri skårene.

**Personvern**

- Historikk sammen med allergier og kosthold kan si noe om helse og livssyn. Behandle alt som følsomt fra første dag.
- Tre valg hver for seg: ha historikk, bruke den til egne forslag, bidra til felles anslag. Det siste er av som standard.
- Kalenderen virker uten historikk og vurdering. Da mister man bare variasjon over tid og innsikt, og appen sier det.
- Brukeren kan slette én registrering, all historikk eller kontoen, og laste ned sine data.
- Felles anslag bygger bare på tall, aldri fritekst, og vises ikke for små grupper.
- Logger inneholder handling og id, aldri rettnavn, fravalg eller fritekst.
- Det agenten henter, behandles av tjenesten brukeren har valgt. Samtykkesiden sier hva hver tillatelse deler.

## 9. Leveranser

Hver leveranse kan brukes alene, slås av og kontrolleres for seg.

| # | Leveranse | Brukeren får | Avhenger av |
| --- | --- | --- | --- |
| **1** | **Dagens middag** | Legg en rett på en dag, se den på forsiden, «Lag nå», «Ferdig!», angre | Ingenting |
| 2 | Hverdagen endrer seg | Flytt, bytt, lås, rester, porsjoner, valgfri statistikk etter matlagingen (tid, vanskelighet, smak) og «Ikke foreslå igjen» | 1 |
| 3 | Handleliste fra planen | Varer per handledag, med forskjellen vist før lagring | 1, bruker #852 |
| 4 | Opplysninger om retter | Feltene i del 2, verktøy for Kunnskap og samlet «Gjør synlig» | Kan gå parallelt med 1 |
| 5 | Hele måltider | Kombinasjoner og enkle komponenter | 4, regler fra Kunnskap |
| 6 | Motoren uten skjerm | Ingenting synlig. Prøves på testmenyene | 2, 4, 5 og testmenyer fra Kunnskap |
| 7 | Menyforslag i appen | «Foreslå middager», bytt én dag, alternativer, forklaring | 6, nok middager, vedtatte vekter |
| 8 | Agenten kan planlegge (bygget) | Verktøyene i del 7. Lesing av plan kan komme rett etter 2 | 2, 7, ja til skrivetilgang |
| 9 | Dra-og-slipp (bygget) | Dra måltider mellom dager | 2 |
| 10 | Pakninger, beholdning og holdbarhet (bygget, venter på tall i [#1068](https://github.com/peohol/etisk-mat/issues/1068), [ADR](../adr/20270101-vmzd-apnede-pakker-teller-som-penger-i-menyforslag.md)) | Mindre svinn, rester over ukegrensen | 3, 7, kilder godkjent |
| 11 | Innsikt (siste 30 dager er bygget, [ADR](../adr/20270101-b7xm-oppsummeringen-av-maltidene-regnes-av-det-som-er-laget-og-sp.md)) | Siste 30 dager, deretter ernæring | 2 og en måned med historikk. Ernæring krever [#846](https://github.com/peohol/etisk-mat/issues/846) |
| 12 | Personlige anslag | Steg 1 i del 8 | 11 |

Enkel handleliste er flyttet foran motoren, fordi mye av beregningen alt finnes og den gir verdi uten den. Pakninger og beholdning blir stående senere, som i produktplanen. Egne oppskrifter er et separat spor og påvirkes ikke.

### Avhengigheter til Kunnskap

| Kunnskap leverer | Trengs til | Kan begynne |
| --- | --- | --- |
| Testmenyer med håndregnet fasit | 6 | Pågår i kunnskapsplanen |
| Kriterier for kombinasjoner. Helt måltid alene er avgjort (`completeFor`, ADR 20270101-h4x4) | 5 | Nå |
| Tid, vanskelighet, hovedråvare, matkultur og resteegnethet per rett | 6 | Nå, i egen fil til leveranse 4 er ute |
| 4 middager som prøve, så 12, så 40–50 | 7 | Når Peder bestiller |
| Liste over beslektede varer | 8 | Nå |
| Forslag til standardvekter med eksempler, sammen med Dev | 7 | Når 6 kan vise virkningen |

**Når er det nok middager?** Motoren vises først når den kan fylle to uker på rad uten å gjenta en rett, med minst fire vegetarmiddager i uka, for en bruker uten fravalg. Samme prøve kjøres med vegansk, glutenfritt og 30 minutter, og appen sier fra når den ikke går.

### Ferdig når, og kontroll

| # | Ferdig når | Viktigste kontroll |
| --- | --- | --- |
| 1 | Null trykk for å se dagens rett, ett for å starte og ett for å registrere, på mobil. To raske trykk på «Ferdig!» gir én registrering. Angre fjerner den helt | Tilgang med to brukere mot ekte database. Samtidig lagring fra to enheter. Brukerflyt på mobil med tom og full plan |
| 2 | Seks porsjoner over to dager gir én tilberedning og to måltider, også etter retting og angre | Håndregnet eksempel. Rester blir aldri negative. Historikk endres ikke når planen endres |
| 3 | To retter deler en vare. Fjernes den ene, forsvinner bare dens bidrag. Avkrysning beholdes | Håndregnede lister. Endret oppskrift endrer ikke gammel plan |
| 4 | Kunnskap kan sette og kontrollere feltene uten kodeendring. Manglende verdi vises som ukjent | Skjemakontroll og rolleskille i agent-API-et. Migrasjon bakover og fremover |
| 5 | En kombinasjon får riktig pris, næring og allergener. Ukjent samlet tid summeres aldri | Fasit for tre kombinasjoner. Allergen i én del gjelder hele måltidet |
| 6 | Ingen kravbrudd på noen testmeny. Beste svar i alle små tilfeller, og høyst 5 % fra beste kjente i snitt på realistiske. Samme svar hver gang | Uavhengig evaluering, alle muligheter på små tilfeller, simulering over ett år med faste frø |
| 7 | Eksempelet i produktplanen gir en gyldig meny. Bytte av onsdag endrer bare onsdag. Umulige krav gir en forklaring som er prøvd | Den som unngår koriander, får fortsatt retter med korianderfrø. Et foreldet forslag avvises |
| 8 | Samme bestilling gir samme meny i app og MCP. Simulering skriver ikke | To brukere, tilbakekalt tilgang, gjentatt forespørsel, gammel versjon. Ekte prøve i ChatGPT |
| 9 | Samme flytt kan gjøres med dra, trykk og tastatur | Mobil med berøring, Safari og skjermleser |
| 10 | Kunnskaps regneeksempler går opp. Appen avstår når grunnlaget mangler | Fasiten for holdbarhet og pakninger |
| 11 | Tallene stemmer med håndregning, og hull vises | En middagsmeny fremstilles aldri som hele kostholdet |
| 12 | Anslaget treffer bedre enn oppskriftens tid på senere måltider | Tilbakeprøving. Ellers beholdes oppskriftens tid |

Tilgang mellom brukere, allergener, migrasjoner og agenttilgang regnes som høy risiko og kontrolleres fullt. Tekst, plassering og utseende kontrolleres målrettet. Hver leveranse er én til tre PR-er, og nye tabeller legges til før koden som bruker dem.

## 10. Drift og kostnad

- **Ingen ny tjeneste.** Vercel Pro og Supabase Pro er alt i bruk. Databasen er på 23 MB.
- **Menyforslag** regnes på serveren, fordi app og MCP skal gi samme svar. Med et halvt sekund per forslag og [Vercels pris](https://vercel.com/docs/functions/usage-and-pricing) fra 0,128 dollar per prosessortime koster 10 000 forslag omtrent 0,2 dollar i regnetid, i tillegg til litt minne. Tiden er målt i arbeidsmiljøet, ikke på Vercel.
- **Historikken** er liten fordi oppskriftsversjonene deles. Et par hundre byte per måltid gir under 1 MB per bruker i året.
- **Ingen jobber som går hele tiden.** Utløpte forslag ryddes når brukeren lager et nytt. Ingen varsler i første omgang.
- **Grenser:** fast tak på antall dager, runder og forslag per minutt, både i appen og MCP.
- **Språkmodell** brukes bare hos brukerens egen agent, og betales av brukeren.
- **Avslåing:** én bryter per område (kalender, motor, skriving fra agent). Data bevares når den slås av.

### Risiko

| Risiko | Tiltak |
| --- | --- |
| For få middager gjør forslagene kjedelige | Kalenderen først. Motoren vises ikke før dekningen er god nok |
| Kalenderen brukes ikke, så historikken blir tom | Se etter to uker på hvor ofte «Ferdig!» faktisk brukes, før motoren bestilles |
| Antatt inntak tas for å være sant | Merkes i data og tekst, og teller aldri som bekreftet |
| Tidsanslag er feil | Intervall, øvre grense for krav, og egne målinger senere |
| dnd-kit og Smett er under utvikling | Låst versjon, og alt kan gjøres uten |

## 11. Beslutninger for Peder

| Valg | Trengs før | Anbefaling |
| --- | --- | --- |
| Hva som bestilles først | Start | Leveranse 1 fra Dev, og prøvepartiet på fire middager fra Kunnskap |
| Er stjernene private? | 2 | Ja. Én vurdering, privat som standard, med frivillig bidrag til snittet på nettstedet. Ingen har vurdert noe ennå, så ingenting må flyttes |
| Kan tid og vanskelighet anslås når kilden ikke sier det? | 4 | **Avgjort 01.01.2027: ja, merket som anslag**, som intervall, foreslått av én agent og kontrollert av en annen ([ADR](../adr/20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md)) |
| Reglene for hele måltider, også brød og poteter uten egen oppskrift | 5 | Kunnskaps forslag. Peder godkjenner reglene, ikke hver kombinasjon |
| Standardvekter og hvor mye variasjon skal bety | 7 | Avgjøres med ferdige eksempelmenyer foran seg |
| Skal brukerens agent kunne endre planen? | 8 | Ja, med eget samtykke og angre |
| Ernæring per person i en husstand | 11 | Vent. Trengs ikke for middager |

Bare det første valget må tas nå.

## Slik er dette undersøkt

- Koden på `main` (`a93ae86`), kalenderutkastet i #852, og databasen (bare lesing).
- PRINSIPPER.md i `peohol/app-prinsipper`, § 4 om oppmerksomhet og § 6 om enkelhet og naturlig språk.
- Nanomols regler, simulering og kode for vaktfordelingen, og Smett 0.2.0.
- Svar mellom prosjektene i #835: [Dev](https://github.com/peohol/etisk-mat/issues/835#issuecomment-8129834102) og [Kunnskap](https://github.com/peohol/etisk-mat/issues/835#issuecomment-8129869681).
- Forsøket med metodene brukte oppdiktede tall med faste frø. Resultatene sier noe om metodene, ikke om hvor gode menyene blir med våre oppskrifter. Det må prøves på nytt med Kunnskaps testmenyer i leveranse 6.
