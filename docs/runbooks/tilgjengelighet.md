# Runbook: er varene å få i Norge?

Varene i en oppskrift skal kunne kjøpes i vanlige norske dagligvarebutikker eller på Vinmonopolet
([ADR 20270102-vftf](../adr/20270102-vftf-tilgjengelighet-i-norske-butikker-som-opptakskrav.md)). Dette er et krav for å komme inn, ikke
en skår. Vurderingene ligger i `data/availability/ingredients.json`, eies av Kunnskap og kontrolleres av en annen i PR-en. En vare
vurderes én gang og gjenbrukes i alle oppskrifter.

## Klassene

| Klasse | Når | Følge |
| --- | --- | --- |
| `common` | Selges nå i minst to dagligvarekjeder, og minst én lavpriskjede (KIWI, REMA 1000, Bunnpris) har eller har hatt den | godkjennes |
| `larger_stores` | Selges nå hos MENY, SPAR eller Coop, men oppfyller ikke den over | godkjennes |
| `vinmonopolet` | Vin, sherry, brennevin og annet som i Norge selges på Vinmonopolet. Skrives for hånd med en `note` | godkjennes |
| `specialty` | Finnes hovedsakelig i spesialbutikk, hos grossist eller på restsalg | må tilpasses |
| `hard_to_find` | Flere søkeord og et kontrollsøk, og en positiv grunn til at den ikke er å få | må tilpasses eller forkastes |
| `unknown` | Ikke avklart | stopper til den er avklart, men forkaster aldri |

- «Selges nå» er en pris fra de siste tolv månedene. Kassalapp følger ikke lenger KIWI, REMA 1000 og Coop, så der betyr et eldre
  treff at kjeden har hatt varen. Hos de andre betyr det at den trolig er gått ut.
- Oda og Joker teller som kjeder, men er ikke nok alene. Spesialbutikk, grossist og restsalg teller ikke.
- **Et tomt søk dokumenterer ingenting.** Prøv norsk navn, synonymer og kildens ord, og gjør et kontrollsøk på en vare i samme
  gruppe. Ferske varer, løsvekt og sesongvarer er ofte dårlig dekket. Er varen en åpenbar norsk hverdagsvare, settes klassen med en
  begrunnelse i `note` og lavere confidence.
- **Vinmonopolet regnes som lett å få** (Peder 2.1.2027). Vinen blir stående i oppskriften, og alle tall gjelder retten med vin.
- **Formen teller.** Tørre kidneybønner er ikke det samme som hermetiske. Da får formen sin egen post med `variant.conditions`. Uten en slik post gjelder den
  vanlige varen, så `pnpm pipeline availability` lister formene i nye oppskrifter.

## Posten

```json
{
  "ingredientId": "ing-mvt-gulost",
  "variant": { "name": "Monterey Jack", "terms": ["monterey jack", "jack cheese"] },
  "class": "hard_to_find",
  "basis": {
    "checkedAt": "2027-01-02T12:00:00.000Z",
    "searchTerms": ["monterey jack", "jack ost"],
    "controlSearch": "cheddar",
    "note": "Ingen treff. Cheddar ga 95 varer samme dag."
  },
  "alternative": {
    "ingredientId": "ing-mvt-gulost",
    "text": "mild gulost, for eksempel Norvegia",
    "reason": "Mild, halvfast og smelter likt."
  },
  "confidence": 0.8
}
```

- Uten `variant` gjelder posten den vanlige varen. En sort blir aldri en ny ingrediens; den er en `variant`.
- `terms` er ordene kilden kan bruke, også på engelsk. `conditions` er tilstanden på linjen i oppskriften («tørket»).
- `note` er påkrevd når klassen ikke følger av butikkene i `chains`. Koden regner ut klassen på nytt og stopper ellers.

## Slik brukes registeret

1. **Rett etter uthentingen**, før noe annet hentes eller regnes ut. Agenten som leser kilden, lister det kilden ber om av bestemte
   sorter, og om hver er et eksempel, en anbefaling eller nødvendig for retten. Bare det nødvendige stopper, når det ikke er lett å få
   eller ikke er vurdert.
2. **Når ingrediensene er koblet**, før næring, pris og skår. Alle linjer som ikke er valgfrie, må være `common`,
   `larger_stores` eller `vinmonopolet`. Ellers holdes oppskriften tilbake.

Ferdige oppskrifter stoppes ikke når de regnes ut på nytt. En test sier fra når en oppskrift i bruk har en vare som ikke er vurdert.
Hentes kilden til en ferdig oppskrift på nytt, kontrolleres varene som for en ny. Versjonen vi har, blir stående imens.

## Når en oppskrift har stoppet

Kjørings-PR-en viser meldingen «Tilgjengelighet: …».

1. Er varen ikke vurdert, slå den opp:
   ```bash
   pnpm pipeline availability --dry-run                                    # alt som mangler i oppskriftene
   pnpm pipeline availability "ing-eksempel=norsk navn|synonym|english name"   # egne søkeord
   ```
   Kommandoen skriver bare `common` og `larger_stores`. Se at hvert produkt er riktig vare, og slå opp igjen med smalere søkeord når
   det ikke er det («pepper sort», ikke «pepper», som også er brus). Resten, og alle sorter og former, skrives for hånd.
   En ny vare fra en [tilpasning](tilpasninger.md) må først opprettes med `pnpm pipeline adapt`.
2. Er varen `specialty` eller `hard_to_find`: skriv en [tilpasning](tilpasninger.md) når det finnes en forsvarlig erstatning, og legg
   den i `alternative`, så neste oppskrift får forslaget. Ellers tas oppskriften ut med
   [`withdraw`](routine-oppskriftsimport.md#ta-en-ferdig-oppskrift-ut-av-bruk).
3. Når PR-en er på main, går oppskriften videre i neste kjøring.

Norske navn, internasjonale retter og gode vegetariske og veganske alternativer skal ikke falle ut bare fordi varen er uvant. Det som
teller, er om den faktisk selges.
