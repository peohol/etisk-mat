# Runbook: Oppskriftsflyten fra innsending til vurdering

Hvem som gjør hva mellom kjøringene (ADR 20261226-d56f). Repo-eier trenger ikke denne siden.

| Ledd | Hvem | Hva starter det |
|---|---|---|
| Importere og kjøre oppskrifter, lage kjørings-PR | Utføreren | Innsending eller `advance_recipe_flow` |
| Kontrollere og merge kjørings-PR-en | Kontrolltråden i Dev | Melding fra utføreren; timesvakten purrer |
| Få i gang en kjørings-PR som har stoppet | Timesvakten finner den, koordinatoren i Dev peker ut hvem som retter | Rød CI, konflikt eller funn uten svar |
| Legge oppgaver i køen og bestille neste kjøring | `advance_recipe_flow` | Timesvakten, og Kunnskap etter hver runde |
| Løse oppgavene | Arbeidstråd i Kunnskap | Melding fra koordinatoren i Dev |
| Kontrollere løsningene | Egen kontrolltråd i Kunnskap | Kunnskaps koordinator |

**Fullmakt (Peder, 26.12.2026): på prøve med de fire pilotoppskriftene.** Timesvakten får kalle handlingen til de
fire er vurdert, alltid avgrenset til dem:

```json
{
  "candidateIds": [
    "b76c4a50-5080-40a4-896e-0f03b48ab97a",
    "9132d963-6c53-4a04-9e70-c15e5b250eb4",
    "648b66c7-5fcb-4bf7-8a5c-a4ffad48e9d8",
    "01ba9fc9-c98c-4a86-accb-a36e0c3b8158"
  ]
}
```

(Arme riddere, pasta med spinat og pekannøtter, søtpotetfries med lønnesirup, timatim fitfit.) Den store
piloten krever et nytt ja. Utenfor prøven, eller når vakten er nede, kaller koordinatoren i Dev
handlingen når en kjørings-PR er rullet ut.

## Timesvaktens runde

0. **Gjelder prøven ennå?** Kall `list_recipe_decisions`. Står ingen av de fire der lenger, er de vurdert og
   prøven over: ikke kall flyten. Si fra til koordinatoren én gang.
1. Kall `advance_recipe_flow` med `candidateIds` fra fullmakten (connectoren «Etisk mat arbeid»). Svarer den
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
3. **Noe står fast:** send koordinatoren hvert punkt i `attention`, og `run.outcome` `failed`, `skipped` eller
   `outside_scope` (med `run.outsideScope`), én gang per sak (nøkkel: grunn og id, i samme fil).
4. **Kjørings-PR som har stoppet** (gjelder alltid, også når prøven er over). En åpen PR med tittel som
   begynner med «Oppskriftskjøring», er rød, i konflikt med `main` eller har et kontrollfunn uten svar.
   Dette gjelder i stedet for den vanlige purringen av skrivetråden:
   - Finnes det alt en åpen PR eller en tråd i arbeid som retter årsaken: ikke gjør noe.
   - Er årsaken borte på `main`, eller er det bare konflikt: be utførertråden (lenken øverst i PR-en) flette
     inn `main`. Meldingen åpner tråden igjen.
   - Ellers: send koordinatoren PR-en og feilen, og be om en eier.

   Én melding per sak og HEAD. Står PR-en like stille etter to runder, si fra til koordinatoren igjen.
5. Ellers: ingenting å melde.

Mangler handlingen i connectoren, søk igjen etter et minutt. En økt som startet før et verktøy kom, får det
aldri: da må vakten flyttes til en ny tråd. Si fra til koordinatoren. Blir `candidateIds` avvist, gjelder det
samme: kall aldri flyten uten avgrensningen under prøven.

Vakten løser ingen oppgaver, kontrollerer ingenting og bruker ingen andre skrivehandlinger.

## Koordinatoren i Dev

- Send meldingen om oppgaver videre til Kunnskap (AGENTS.md, «Samarbeid mellom Dev og Kunnskap»).
- **En kodefeil som holdt en oppskrift fast, er rettet og ute:** mangler en linje vekt, eller er problemet
  borte, åpner flyten den blokkerte oppgaven selv (`steps.enqueue_recipe_issue_tasks.reopened`). Alt annet
  svarer den som rettet feilen på med `answer_blocked_task`, med lenke til PR-en.
  Har oppskriften ingen oppgave eller lagret løsning, og bare holdes av kontrollens funn: bestill den med
  `request_recipe_reruns` og `codeFix` (PR-nummeret og oppskriftene). Timesvakten gjør ikke dette.
- **En kjørings-PR er rød på grunn av en kodefeil:** utførertråden retter ikke kode. Kontrolltråden
  eller timesvakten sier fra til koordinatoren, som setter en ledig tråd til å rette feilen i en egen PR. Når
  den er merget, får utførertråden (som eier grenen) beskjed om å flette `main` inn, uten ny kjøring.
- `run_overdue`: finn kjørings-PR-en eller utførertråden og få den ferdig.
- `outside_scope`: noe utenfor vaktens fullmakt er også klart, og en kjøring tar alltid med alt. Bestill en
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
