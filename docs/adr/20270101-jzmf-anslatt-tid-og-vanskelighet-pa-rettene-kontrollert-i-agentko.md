# ADR 20270101-jzmf: Anslått tid og vanskelighet på rettene, kontrollert i agentkøen

- Status: Akseptert
- Dato: 2027-01-01
- Bygger på: ADR 20261226-hp95, ADR 0177, ADR 20270101-h4x4

## Kontekst

Menymotoren må vite hvor lang tid en rett tar, hvor vanskelig den er, hva den er bygget rundt, hvilket kjøkken den kommer
fra og om den egner seg som rest. Kildene sier det sjelden, og kildens tid er ofte feil: bare 6 av 22 middager har en tid,
og ingen har aktiv tid. ADR 20261226-hp95 tillot bare tider som står i kilden.

Peder svarte 01.01.2027 «Ja, merket som anslag» på om appen skal vise anslag på tid og vanskelighetsgrad.

## Beslutning

1. **Egne felt, atskilt fra kilden.** `RecipeMenuFacts` i `packages/domain` har tid (aktiv, totalt og forberedelse i
   forveien, som intervall), vanskelighet, hovedråvare, kjøkken og rest. `Recipe.totalTimeMinutes` er fortsatt bare kildens
   tid, og punktene i ADR 20261226-hp95 gjelder ellers uendret: en modell kan ikke skrive tider i oppskriften eller stegene.
2. **Én foreslår, en annen kontrollerer.** `propose_recipe_menu_facts` lagrer et forslag, og `review_recipe_menu_facts`
   avgjør det. Databasen krever at nøklene er ulike. Kontrolløren gjør sitt eget anslag først. Blir de ikke enige, er feltet
   null og vises som ukjent.
3. **I databasen, ikke i oppskriftsfila.** Da kan Kunnskap fylle ut og rette feltene uten kjøring, PR eller utrulling.
   Porsjonene og kategoriene ligger i fila fordi de endrer tallene i skårene. Disse feltene gjør ikke det.
4. **Vurderingen gjelder oppskriften den ble gjort for.** Den lagres med porsjoner, råvarer (mengde og tilstand) og
   nedtellinger. Endres noe av det, vises den ikke, og oppskriften står som `outdated`. Ny ordlyd i stegene skjuler den ikke,
   men `stepsChanged` sier fra til agentene, siden 19 av 47 oppskrifter ikke har nedtellinger.
5. **Koden avviser det som ikke kan stemme** (hovedråvare som ikke er i retten, totaltid kortere enn ett av stegene, aktiv
   tid over totaltiden) og viser kontrolløren avvik fra kildens tid og vanskelighet.
6. **Gruppen til hovedråvaren (fisk, belgvekst osv.) lagres ikke.** Den utledes av ingrediensen når motoren trenger den.

## Vurdert og ikke valgt

- **Lese inn de 16 ferdige vurderingene fra `docs/product/menyopplysninger-*.json` i migrasjonen.** Fremgangsmåten i 17
  oppskrifter er skrevet om siden, og kjøkken mangler. Kunnskap legger dem inn med verktøyene, og da er løpet prøvd.
- **En egen oppgavetype i køen for å foreslå.** `list_recipe_menu_facts` viser hva som mangler. Bare kontrollen trenger køen.

## Konsekvenser

- Anslagene er ikke målt. Sikkerheten er derfor høyst 0,6, og «høyst 30 minutter» prøves mot den lengste tiden.
- Gamle vurderinger beholdes som `replaced` og `rejected`, så metoden kan måles mot tidene folk faktisk bruker.
- Migrasjonen er bare et tillegg. Uten tabellen vises opplysningene som ukjent.
