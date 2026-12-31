# Hvordan porsjoner brukes i dag

31. desember 2026 · Etisk mat Dev · Del av [utredningen av porsjonssystemet](README.md). Beskriver koden slik den er på `main`.

## Hvor tallet kommer fra

Oppskriften har ett tall, `servings`, som både er kildens opplysning og det alt annet deles på.

| Kilden sier | Det som lagres | Leseren ser | Synlige retter |
|---|---|---|---:|
| Ett antall | Tallet. Avviker oppskriften fra kilden, stopper kjøringen (`servingsMismatch`) | «4 porsjoner» | 19 |
| Et intervall | Midten, rundet opp, og intervallet (`servingsRange`) | «6–8 porsjoner» | 3 |
| Ingenting | Et anslag én agent har foreslått og en annen godkjent (`servingsNotInSource`, `servingsEstimateApproved`) | «ca. 4 porsjoner (anslått)» | 16 |

- Reglene står i `packages/domain/src/recipeServings.ts` og [ADR 20261226-a2bw](../../adr/20261226-a2bw-tall-i-importerte-oppskrifter-kommer-fra-kilden-aldri-fra-mo.md).
- **Kildens ord blir ikke med på oppskriften.** De ligger bare i arbeidsfilen fra uthentingen. For to av de synlige rettene (rød linsesuppe og
  timatim fitfit) er heller ikke ordlyden lagret der, bare tallet.
- **Agentene kan ikke endre et tall kilden oppgir.** `set_servings` er bare lov når kilden er taus. En administrator kan overstyre i
  redigeringen, men da forsvinner kildens intervall.
- **Ingen kontroll ser på om porsjonen er rimelig.** Et anslag kontrolleres mot vekt og energi av en agent, men et tall fra kilden går rett gjennom.
- `servings` skiller ikke personer fra enheter. «12 skiver» og «12 personer» blir det samme.

## Hva som avhenger av porsjonstallet

| Beregning | Avhenger av tallet? | Hvordan |
|---|---|---|
| Næring og energi per porsjon | Ja | Hele oppskriften delt på antallet (`recipeNutrients.ts`) |
| Pris per porsjon og prissortering | Ja | Samme deling (`recipePrice.ts`) |
| «Mest for pengene» | Ja, gjennom prisen | 20 % av vektingen. Etikkdelen endres nesten ikke |
| Klima per porsjon (visning) | Ja | Samme deling. Skåren bruker tall per kilo |
| Helseskår | Litt | Bare salt regnes per porsjon, og det er halvparten av saltdelen. Resten er per 100 g eller 100 kcal |
| Etikkskår | Svakt | Bare gjennom helse |
| Miljøskår og dyrevelferd | Nei | Regnes av hele retten |
| Allergener, kosthold, kategorier, tider | Nei | |
| **Mengder av tilbehør regnet per person** | **Ja, innholdet i retten endres** | `gramPerServing`: 55 g ris, 75 g pita, 100 g salat, 5 g olje. Finnes i ni retter |

Målt ved å halvere og doble porsjonstallet i alle 38 retter, uten å endre innholdet: helse flytter seg høyst **1,8 poeng**, etikk høyst **0,6**, og miljø og
dyrevelferd **0**. Se [simuleringen](simulering.md#skårene).

### Søtpotetfries og bananbrød (#1024)

Funnene i [#1024](https://github.com/peohol/etisk-mat/issues/1024) skyldes **ikke** porsjonsgrunnlaget. Med halvt eller dobbelt porsjonstall endres helseskåren for
søtpotetfries med høyst 0,2 poeng og for bananbrød med høyst 0,6. Saken handler om hvordan delskårene veies, og er ikke rørt her.

## Skalering

Faktoren er `ønsket antall / oppskriftens antall`, eventuelt ganget med `kcal-mål / kcal per porsjon`.

| Sted | Antall | Kcal-mål |
|---|---|---|
| Oppskriftssiden | Ja | Ja |
| Matlagingsmodus åpnet fra oppskriften | Ja | Ja |
| Oversikten: pris og «Mest for pengene» | – | Ja |
| Kalender, matlaging åpnet derfra, og handleliste | Ja | **Nei** |
| MCP `get_recipes` og `check_menu` | Ja | Nei. Matprofilen oppgir målet, men verktøyene bruker det ikke |

**Kcal-målet gjelder hver rett alene**, uansett hva slags rett det er. Med 600 kcal blir salsaen (14 kcal per porsjon) skalert rundt 43 ganger, og prisen
fra 7 til omtrent 300 kr. Frikadellene blir 600 kcal kjøttkaker, og potetene kommer i tillegg.

**Praktiske mengder** ([#998](https://github.com/peohol/etisk-mat/issues/998), [beskrivelse](../../product/praktiske-mengder.md)) virker som de skal for dette formålet. Motoren regner alltid fra
oppskriftens egne mengder og velger mål én gang. Energi og pris vises for de valgte mengdene og sendes ikke tilbake inn i skaleringen. Derfor
kan avrundingene ikke hope seg opp, og porsjonssystemet trenger ingen endring der.

## Kalender og handleliste

- En planlagt rett lagrer antall porsjoner, eller «oppskriftens eget antall». Mengdene regnes fra oppskriften slik den er **nå**.
- Endres porsjonstallet på en oppskrift, betyr derfor «4 porsjoner» i en framtidig plan noe annet enn før. Mat som er laget, har et øyeblikksbilde og
  endres ikke.
- «Oppskriftens eget antall» gir samme mengde mat før og etter.

## Menymotoren (ikke bygget)

- Den tekniske planen går ut fra **to porsjoner per middag** og bruker pris, energi og protein per porsjon. Alle tallene arver ulikhetene i porsjonstallet.
- Planen har et eget felt, «helt måltid alene», som ikke finnes i appen ennå. Prøvevurderingene (`completeMeal` for 16 retter) blander tre spørsmål: om retten
  serveres alene, om den har nok energi per porsjon og om den er næringsrik nok.
- Kombinasjoner av flere retter er planlagt med rolle og porsjoner per del. Det passer med forslaget i utredningen.

## Samme regning flere steder

- `ønsket / oppskriftens antall` skrives på nytt fem steder: oppskriftssiden, matlagingsmodus, handlelista, `get_recipes` og `check_menu`.
- Deling på porsjoner gjøres hver for seg i næring, pris, klima og avrunding. Alle bruker samme felt, så tallene er like i dag.
- «Porsjon» har fire betydninger i koden: kildens antall, det vi deler på, Matvaretabellens porsjon for tilbehør (`gramPerServing`) og brukerens porsjon etter kcal-målet.
