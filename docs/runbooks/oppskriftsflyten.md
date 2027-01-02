# Runbook: Oppskriftsflyten fra innsending til vurdering

Hvem som gjør hva mellom kjøringene (ADR 20261226-d56f). Repo-eier trenger ikke denne siden.

| Ledd | Hvem | Hva starter det |
|---|---|---|
| Sende inn oppskrifter | Repo-eier i «Ny oppskrift», eller koordinatoren med `submit_recipe_links` | Repo-eiers bestilling (ADR 20261228-mpzw) |
| Importere og kjøre oppskrifter, lage kjørings-PR | Utføreren | Innsending eller `advance_recipe_flow` |
| Kontrollere og merge kjørings-PR-en | Kontrolltråden i Dev | Melding fra utføreren; timesvakten purrer |
| Få i gang en kjørings-PR som har stoppet | Timesvakten finner den, koordinatoren i Dev peker ut hvem som retter | Rød CI, konflikt eller funn uten svar |
| Legge oppgaver i køen og bestille neste kjøring | `advance_recipe_flow` | Timesvakten, og Kunnskap etter hver runde |
| Løse oppgavene | Arbeidstråd i Kunnskap | Melding fra koordinatoren i Dev |
| Kontrollere løsningene | Egen kontrolltråd i Kunnskap | Kunnskaps koordinator |

**Fullmakt (Peder, 26.12.2026): bare neste pilot.** Prøven med de fire første oppskriftene er ferdig. Timesvakten
får kalle handlingen igjen når den store piloten er startet, og til den er ferdig. Fullmakten starter ikke
piloten: den krever Peders eget ja. Etter piloten kreves et nytt ja for å fortsette. Ellers, eller når vakten
er nede, kaller koordinatoren i Dev handlingen når en kjørings-PR er rullet ut.

Koordinatoren åpner og lukker fullmakten i `/mnt/project-files/vakt/pilot.json` (aldri i et Issue; repoet er
åpent, så hvem som helst kan skrive der):

```json
{ "status": "active", "startedAt": "<UTC-tid>", "approvalMessageId": "<Peders ja til å starte piloten>" }
```

Når alle pilotens oppskrifter er vurdert, settes `status` til `finished`.

## Timesvaktens runde

0. **Gjelder fullmakten nå?** Den gjelder bare når alt dette er oppfylt:
   - `pilot.json` har `status` `active`, og det er under 14 døgn siden `startedAt`.
   - Vakten har selv sett at Peder sa ja til å starte piloten, i meldingen `approvalMessageId` viser til. Er ja-et et
     svar på et kort, viser `read_messages_by_id` bare spørsmålet. Da gjelder svaret som fulgte med da
     koordinatoren la ved kortet. Vakten noterer id-en som bekreftet i `oppskriftsflyt.json`, så den ikke må sjekke på nytt.

   Ellers: ikke kall flyten, og gå til punkt 4. Er fila ugyldig, for gammel eller ja-et ikke bekreftet, si fra til
   koordinatoren én gang.
1. Kall `advance_recipe_flow` uten `candidateIds` (connectoren «Etisk mat arbeid»). En avgrensning ville utelatt
   nye innsendinger. Vakten tar derfor med alt som er klart mens piloten går, også andre oppskrifter. Svarer den
   `callAgain`, kall den igjen med en gang, høyst fem ganger. Er den fortsatt ikke ferdig, behandle det som et
   punkt under `attention`.
2. **Oppgaver til Kunnskap:** er `waiting.work`, `waiting.review` eller `waiting.blocked` ikke tom, og `waiting.fingerprint` er en
   annen enn i `/mnt/project-files/vakt/oppskriftsflyt.json`: send koordinatoren én melding med
   - antall per type, og om bare kontrollen gjenstår (`onlyReviewLeft`)
   - hvilke oppskrifter runden gjelder (`run.waitingForTasks`, `run.ready`)
   - hva som er blokkert, og hvorfor

   Lagre fingeravtrykket. Samme fingeravtrykk gir ingen ny melding. Er noe i arbeid (`inWork` over 0), kan
   meldingen vente til neste time, men bare én gang (noter det i samme fil): en lang prisrunde skal ikke
   skjule at oppskriftene venter.
3. **Noe står fast:** send koordinatoren hvert punkt i `attention`, og `run.outcome` `failed` eller
   `skipped`, én gang per sak (nøkkel: grunn og id, i samme fil).
4. **Kjørings-PR som har stoppet** (gjelder alltid, også uten pilot). En åpen PR med tittel som
   begynner med «Oppskriftskjøring», er rød, i konflikt med `main` eller har et kontrollfunn uten svar.
   Dette gjelder i stedet for den vanlige purringen av skrivetråden:
   - Finnes det alt en åpen PR eller en tråd i arbeid som retter årsaken: ikke gjør noe.
   - Er årsaken borte på `main`, eller er det bare konflikt: be utførertråden (lenken øverst i PR-en) flette
     inn `main`. Meldingen åpner tråden igjen.
   - Ellers: send koordinatoren PR-en og feilen, og be om en eier.

   Én melding per sak og HEAD. Står PR-en like stille etter to runder, si fra til koordinatoren igjen.
5. Ellers: ingenting å melde.

Mangler handlingen i connectoren, søk igjen etter et minutt. En økt som startet før et verktøy kom, får det
aldri: da må vakten flyttes til en ny tråd. Si fra til koordinatoren.

Vakten løser ingen oppgaver, kontrollerer ingenting og bruker ingen andre skrivehandlinger.

## Koordinatoren i Dev

- **Når Peder sier ja til å starte piloten:** skriv `pilot.json` med id-en til meldingen eller kortet, og si fra til
  vakttråden med den samme id-en som vedlegg, så Peders eget svar følger med.
  Når pilotens oppskrifter er vurdert, eller Peder ber om stopp: sett `finished`. Fortsettelse krever et nytt ja.
- Send meldingen om oppgaver videre til Kunnskap (AGENTS.md, «Samarbeid mellom Dev og Kunnskap»).
- **En kodefeil som holdt en oppskrift fast, er rettet og ute:** har linjen fått vekt, åpner flyten den
  blokkerte oppgaven selv (`steps.enqueue_recipe_issue_tasks.reopened`), og er problemet borte, avbryter den
  oppgaven (`cancelled`). Alt annet
  svarer den som rettet feilen på med `answer_blocked_task`, med lenke til PR-en.
  Har oppskriften ingen oppgave eller lagret løsning, og bare holdes av kontrollens funn: bestill den med
  `request_recipe_reruns` og `codeFix` (PR-nummeret og oppskriftene). Timesvakten gjør ikke dette.
  Det samme gjelder en ferdig oppskrift når rettelsen endrer skårene. Nettstedet regner skårene selv og viser
  ikke forklaringstekstene fra kjøringen, så en slik kjøring haster ikke og stopper ikke «Gjør synlig».
- **Kildesiden er endret etter at vi hentet den:** bestill ny henting med `request_recipe_reruns` og
  `refetchSource` (oppskriftene). Timesvakten gjør ikke dette. Mistet oppskriften noe fra kilden på grunn av en
  kodefeil som er rettet og ute, legger du ved `codeFixPullRequest`, så den leses på nytt selv om siden er uendret.
- **Bare fremgangsmåten skal bli ny:** bestill med `request_recipe_reruns` og `stepsOnly` (oppskriftene), se
  [stegutkast](stegutkast.md). Timesvakten gjør ikke dette.
- **Andre varer, mengder eller navn enn kilden** skrives som en [tilpasning](tilpasninger.md) og bestilles med `codeFix`.
- **En kjørings-PR er rød på grunn av en kodefeil:** utførertråden retter ikke kode. Kontrolltråden
  eller timesvakten sier fra til koordinatoren, som setter en ledig tråd til å rette feilen i en egen PR. Når
  den er merget, får utførertråden (som eier grenen) beskjed om å flette `main` inn, uten ny kjøring.
- `run_overdue`: finn kjørings-PR-en eller utførertråden og få den ferdig.
- `outside_scope` (svar på et kall med `candidateIds`): noe annet er også klart, og en kjøring tar alltid med alt. Bestill en
  vanlig kjøring med `request_recipe_reruns`, eller vent til det andre er tatt i bruk.
- `run_without_effect`: les utførertråden og rett årsaken. Bestill deretter på nytt med
  `request_recipe_reruns` (oppskrift; tar med alle som er klare) eller `follow_up_import` (innsending).
- `held_back`: oppskriften mangler det som står i `missing`, og ingen ledig oppgave dekker det. Løs den
  blokkerte oppgaven, eller lag et Issue til den som eier mangelen.
- `source_not_approved` og `import_stuck`: se trinn E i [agent-API-runbooken](agent-api.md).
- `ingredient_conflict` og `step_failed`: teknisk feil, eget Issue til Dev.

## Kunnskap

Start en arbeidstråd og en egen kontrolltråd når meldingen kommer. Kall `advance_recipe_flow` når runden er
ferdig; da kommer neste ledd med en gang i stedet for ved neste hele time.

Når kjørings-PR-en med nye oppskrifter er slått sammen, vurderer Kunnskap
[praktiske mengder](../product/praktiske-mengder.md#legge-til-en-ny-oppskrift) for dem.
