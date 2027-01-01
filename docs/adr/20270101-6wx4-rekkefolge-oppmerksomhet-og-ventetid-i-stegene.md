# ADR 20270101-6wx4: Rekkefølge, oppmerksomhet og ventetid i stegene

- Status: Akseptert (repo-eiers bestilling 01.01.2027, [#613](https://github.com/peohol/etisk-mat/issues/613); modellen er avklart
  med Kunnskap i [#1059](https://github.com/peohol/etisk-mat/issues/1059))
- Dato: 2027-01-01
- Bygger på: [ADR 0026](0026-recipe-step-model.md), [ADR 0104](0104-recipestep-autoritativ-stegvisning.md),
  [ADR 20261231-h4rj](20261231-h4rj-rolig-og-forutsigbar-arbeidsflyt-i-fremgangsmaten.md) og
  [ADR 20270101-jzmf](20270101-jzmf-anslatt-tid-og-vanskelighet-pa-rettene-kontrollert-i-agentko.md)

## Kontekst

Stegene sto i en god rekkefølge, men appen visste ikke hvorfor. Den kunne ikke si om neste steg må vente på det som
står i ovnen, eller om noe trygt kan gjøres imens. `dependsOn` har ligget i skjemaet siden ADR 0026, men var nesten aldri
utfylt, og en tom liste kunne bety både «ingen» og «ikke vurdert».

## Beslutning

1. **Tre svar per steg, i `flow`:** `activeMinutes` (omtrent hvor lenge hendene er opptatt, et anslag), `unattended` (maten passer
   seg selv etterpå) og `flexible` (kan gjøres tidligere). `dependsOn` sier hva som må være helt ferdig, også ventetiden. Opptatt
   utstyr er også en avhengighet, så det trengs ikke et eget felt.
2. **Ventetiden er ikke et tall agenten skriver.** Den er nedtellingen kokken har startet, og den kommer fra kilden eller fra
   kokkens egen pakke. Noen ventetider er valgfrie, så et steg kokken har gått forbi uten å starte timeren, er ferdig.
3. **Alt eller ingenting.** Mangler ett steg `flow`, eller henger rekkefølgen ikke sammen (`stepFlowProblems`), brukes ingenting,
   og oppskriften virker steg for steg som før. Dette stopper aldri en kjøring; meldingen sier hva som var feil.
4. **Koden gir rådet** (`waitAdvice`), aldri en språkmodell. Den tier når noe som teller ned, krever at kokken står ved. Trenger ikke neste steg det
   som venter, og er det tid nok, sier den at steget kan gjøres nå. Ellers sier den hva neste steg venter på, og foreslår høyst ett steg:
   - det er `flexible`, og alt det trenger, er ferdig. Forvarming, koking, steking og servering er aldri `flexible`.
   - en fjerdedel av tiden til den første timeren ringer, blir til overs, også for en uøvd kokk.
   - det er mer enn 5 minutter igjen, og hele ventetiden er høyst 2 timer.

   Er hele ventetiden over 2 timer, går kokken fra kjøkkenet. Da sier den heller ikke at neste steg kan gjøres nå.

   Grensene er skjønn, satt sammen med Kunnskap, og prøves i piloten.
5. **Opplysningene følger teksten.** Nye oppskrifter får dem i utstyrssteget, og den uavhengige kontrollen ser dem. Oppskrifter
   som alt finnes, får dem med `pnpm pipeline set-step-flow`. De gjelder fra neste utrulling, uten ny skåring eller «Gjør synlig», men bare når
   teksten i databasen er den samme. Endrer redaktøren et steg, faller de bort til de er vurdert på nytt.

## Tabellen `recipe_steps`

Anbefaling: **den har ingen funksjon her og bør fjernes**, sammen med `SupabaseRecipeStepRepository` og `replace_recipe_steps`.
Stegene skrives og leses alltid samlet, med én versjon av oppskriften, og ligger som `structured_steps` på den. Avhengighetene gjelder innenfor
samme liste. En egen tabell ville gitt to kopier som kan bli ulike, og en migrasjon for hvert nytt felt. Ingenting slettes nå; det krever en
egen beslutning (#613).

## Hele måltider

Modellen kan senere gjelde flere retter samtidig: stegene til hovedretten og tilbehøret legges i samme liste, med en felles servering som
venter på begge. Det som mangler, er at tilbehøret har egne steg (i dag er det bare en vare og en mengde), og at steg-id-ene er unike på tvers av retter.
Dette bygges ikke nå.

## Konsekvenser

- Agenten skriver to felt mer per steg, og kontrollen leser én linje mer per steg.
- Oppskriftene som alt finnes, får opplysningene der det er ventetid å bruke, ikke alle (se piloten).

## Piloten (1.1.2027)

Kunnskap skrev først ned hva en erfaren kokk gjør i hver ventetid i ti retter, og fylte så ut opplysningene (#1059, #1081). Rådene
ble regnet ut i raskt, middels og langsomt tempo og holdt opp mot fasiten. Det er en gjennomgang på papir og i nettleser, ikke ved komfyren.

- **Riktig:** etter tre justerte grenser strider ingen råd mot fasiten.
- **Nyttig i seks av ti**, med tidene kilden oppgir: auberginepanne, gazpacho, kikertgryte, lasagne, laks og tzatziki. Der ser kokken at
  arbeid kan gjøres mens noe står, eller at det må vente.
- **Lite eller ingenting i fire:** bananbrød har ikke noe å gjøre imens, tabbouleh sier bare at neste steg må vente, og koshary og
  søtpotetfries har ventetid uten oppgitt tid, så kokken må sette egen timer.
- **Et steg flyttes frem i bare to:** kikertgryte og gazpacho. Ellers står arbeidet alt på riktig plass i teksten.

Derfor får bare retter med en oppgitt ventetid på minst ti minutter og minst to steg etterpå opplysningene nå. Det er åtte til:
gulrotsuppe, karrigryte, kylling i folie, lysing, pasta med svarte bønner, potetmos, ris med tofu og sprø laks. Nye
oppskrifter får dem uansett i utstyrssteget. Resten virker steg for steg som før.
