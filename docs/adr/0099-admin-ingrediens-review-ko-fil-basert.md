# ADR 0099: Admin-review-kø for ufullstendige ingredienser (fil-basert web, fase 3)

Status: foreslått (design – implementeres i slices)
Dato: 2026-06-17
Relatert: ADR 0098 (hold-gate for tomme ingredienssider), 0066 (Supabase admin-kø – fil-basert
erstatter skrive-pathen her), 0062/0067 (ingrediens-review-beslutninger + apply), 0095 (fill-in CLI),
0097 (lokal beslutning uten Supabase), 0076/0073 (acquire-gaps / nutrition-acquire), 0082/0083 (FAO-tetthet).

## Kontekst

ADR 0098 holder oppskrifter med en TOM ingrediensside tilbake (`blocked_on_ingredients`). Repo-eier
vil ha en **admin-kø i nettleseren** der hver ufullstendige ingrediens får en egen review-side som
lister NØYAKTIG hva som mangler, og lar admin fylle inn data/kilder (som en KI-agent standardiserer),
velge mellom Matvaretabellen-kandidater, merke «ikke mulig å fylle ut», og definere ukjente enheter.

Rammer (avgjort tidligere): miljøet holder **Supabase-nøkler ute** (ADR 0097) og har **ingen live
API-nøkkel** – KI-steg kjøres via fil-håndtrykk (ADR 0053). Repo-eier valgte **web-sider, fil-basert**.
ADR 0066s Supabase-baserte kø (godkjenn/slå sammen/avvis) dekker ikke datautfylling og er
Supabase-avhengig; fase 3 erstatter skrive-pathen med en fil-basert, rikere flyt og lar 0066-UI-et
lese fra samme fil-kø.

## Beslutning (arkitektur)

### 1. Kø-kilde: «ufullstendige ingredienser»
En ingrediens er ufullstendig når en publiserings-blokkerende oppskrift (ADR 0098,
`incompleteIngredients`) refererer den UTEN næringsdata, ELLER den har andre tomme felt
(miljø/pris/tetthet) som admin bør få fylle. Køen utledes deterministisk fra:
- gate-rapporten (`assessIngredientReadiness`) på `blocked_on_ingredients`-kandidater, og
- `create_new`-utkast i `data/pipeline/ingredients/` uten bevis.

### 2. Presist «hva mangler» (ikke bare «miljødata mangler»)
Per ingrediens bygges en **mangelliste** med eksakte felt, ikke dimensjonsnavn:
- **ernæring:** hvilke av de ni domeneenhetene som mangler (kcal, protein, fett, mettet fett,
  karbohydrat, sukker, fiber, salt … – fra `NUTRIENT_MAPPING`).
- **miljø:** CO₂e, arealbruk, vannknapphet, eutrofiering/forsuring, biodiversitet (P&N/AGRIBALYSE/DeDuCE-feltene).
- **pris:** kr/kg (Kassalapp).
- **tetthet:** g/ml (for ts/ss/ml-bruk).
Hvert felt får status «mangler» / «fylt» / «ikke mulig».

### 3. Næringsvalg: radio-kandidater + «Annet»
Når ernæring mangler fordi matchingen var usikker, vises **de mest sannsynlige Matvaretabellen-
kandidatene som radio-valg** (fra `bestAutoMatch().candidates` / acquire-gaps `ambiguous`-listen),
hver med matvarekode + navn + score. Siste radio-valg er **«Annet»**, som avdekker et fritekstfelt
der admin kan skrive f.eks. «bruk Majones, lett, 50 % fett i Matvaretabellen», eller oppgi
næringsinnhold manuelt med kildehenvisning.

### 4. Fritekst → KI-standardisering (fil-håndtrykk)
For hvert manglende element kan admin skrive **data + kilde + forklaring** i fritekst. Siden det ikke
finnes live API i miljøet, går standardiseringen via fil-håndtrykket (ADR 0053):
admin-input skrives til en fil → et nytt KI-steg leser den → KI (modellen) standardiserer til
validerte domeneobjekter (`EvidenceItem` + `AttributeProvenance` mot riktig kilde) → deterministisk
innskriving. Ingen oppdiktede data: mangler kilde, avvises elementet.

### 5. «Ikke mulig å fylle ut»
Per element kan admin krysse av **«ikke mulig å fylle ut»** (med valgfri begrunnelse). Da regnes
elementet som avklart, og opplyses ærlig når ingrediensen/oppskriften publiseres («ingen X-data
tilgjengelig»). Dette er utveien ADR 0098 forutsetter for å frigi en oppskrift.

### 6. Ukjente enheter (klype/neve)
Dukker det opp en udefinert enhet (f.eks. «klype»), kommer den opp som en **enhet admin må definere**:
admin oppgir hva enheten tilsvarer i **enten g eller ml** (ikke begge – forholdet varierer per
ingrediens). Definisjonen lagres slik at linjer med enheten kan løses til masse og inngå i skåringen.

### 7. Persistens (fil-basert, ingen Supabase)
Admins beslutninger lagres som JSON i fil-køen, f.eks.
`data/pipeline/ingredient-completions/<ingredientId>.json` (skjema i `packages/domain`:
`IngredientCompletionDecision` – per-felt: valgt matvarekode | fritekst+kilde | «ikke mulig»; +
enhetsdefinisjoner). Samme «filer som fasit»-mønster som ADR 0095/0097. En `apply`-kommando
realiserer beslutningene (acquire / mapping / density / evidence) og frigir berørte oppskrifter
(`blocked_on_ingredients → canonicalized`, kjør på nytt).

### 8. Web-UI
`/admin/ingredienser/ufullstendige` (liste) + `/admin/ingredienser/[id]` (review-side). Server-
actions skriver beslutnings-fila (progressiv forbedring, ingen klient-JS påkrevd). Leser fil-køen;
ingen Supabase. (Auth er fortsatt utenfor v1, jf. ADR 0066 – ruten `noindex`, ikke lenket.)

## Implementering i slices (anbefalt rekkefølge)
- **3a – domene + utledning:** `IngredientCompletionTask` (utledet mangelliste m/ eksakte felt +
  kandidater + ukjente enheter) og `IngredientCompletionDecision` (lagret) i `packages/domain` + tester.
- **3b – CLI/kø-listing:** `pnpm pipeline complete-ingredients --list` (utledet kø) og `--ingredient
  <id>` (skriv mal), samme håndtrykk-mønster som `fill-in`.
- **3c – KI-standardisering + apply:** håndtrykk-steget (fritekst → validerte objekter) +
  `--apply` som realiserer og frigir oppskrifter.
- **3d – web-UI:** liste- og review-sider som leser køen og skriver beslutnings-fila.
- **3e – ukjente enheter:** enhetsdefinisjon i mangellista + masseløsning.

## Konsekvenser / avgrensninger
- Tett kobling til ADR 0098: gaten produserer køen; køen frigir gaten.
- Ingen Supabase, ingen live API: KI-leddet er et fil-håndtrykk-steg (modellen svarer), klart for en
  senere API-klient (ADR 0050) uten flyt-endring.
- Ingen oppdiktede data: hvert fylt element må ha kilde, ellers «ikke mulig».
- ADR 0066s Supabase-skrive-path blir overflødig for datautfylling; kan beholdes for
  godkjenn/slå sammen/avvis eller migreres til samme fil-kø senere.
- Først når dette er på plass kan de 4 tilbakeholdte Wikibooks-oppskriftene (guacamole, pico de gallo,
  bananbrød, krydret tomatsuppe) frigis – ved at admin fyller eller merker lime­saft, kjernemelk,
  vaniljeekstrakt, kajennepepper og pico-de-gallo-ingrediensen.
