# ADR 0183: Avklaringer som gjenbrukbare regler med virkeområde (avklaringskø del 2)

- Status: Akseptert
- Dato: 2026-12-09
- Relaterte: ADR 0177 pkt. 4 (revisjonslogg og avklaringskø) med tillegget om del 1,
  [moderniseringsplanen](../plans/modernisering-2026-12.md) § 2.3, [runbook](../runbooks/agent-api.md#spørsmål-til-repo-eier-og-regler).

## Kontekst

Del 1 ga blokkerte oppgaver en vei tilbake: koordinatoren svarer på én oppgave av gangen
(`answer_blocked_task`). Men samme faglige spørsmål dukker opp igjen for nye oppgaver (tetthet for
vaniljeekstrakt, avrent vekt for oliven, regel for ferske urter), og svaret bor bare i én oppgaves
payload. ADR 0177 pkt. 4 krever at spørsmål som trenger repo-eiers faglige/normative vurdering, registreres
i en avklaringskø, og at svaret lagres som en avgrenset, gjenbrukbar regel med virkeområde. Repo-eier skal
også kunne se hva som venter på repo-eier uten å gå via tekniske verktøy.

## Beslutning

1. **Ett spørsmål, mange oppgaver.** Tabellen `agent_clarifications` holder spørsmålet i hverdagsspråk
   (tittel, problemstilling, hva som er prøvd, anbefaling), 2–4 svarvalg (navn + hva som skjer) og et
   virkeområde. Blokkerte oppgaver med samme årsak knyttes til spørsmålet (`task_ids`). Et åpent spørsmål
   med samme tittel gjenbrukes: nye oppgaver knyttes til det i stedet for at det stilles på nytt.
2. **Virkeområde.** `ingredients` (id eller slug), `categories`, `dimensions` og `taskKinds`. Hvert felt som
   er satt, må treffe; minst ett felt må være satt (håndheves i Zod og databasen), så en regel aldri gjelder
   alt. Koordinatoren kan snevre inn virkeområdet når svaret registreres, men aldri utvide det (hvert felt
   som var satt, må beholdes med en delmengde av verdiene; håndheves i koden). Et virkeområde med bare
   `dimensions` og/eller `taskKinds` gjelder i praksis alle ingredienser og må velges bevisst.
3. **Livsløp.** `open` → `decided` (gjeldende regel) → eventuelt `retired`; et åpent spørsmål kan trekkes
   (`withdrawn`). Overgangene skjer i databasefunksjoner som også logger i `agent_task_events`.
4. **Svar.** Repo-eier svarer enten i appen (`/admin/sporsmal`, ett trykk på et svarvalg, valgfri merknad)
   eller til koordinatoren, som registrerer svaret med `decide_clarification` og oppgir hvem som avgjorde.
   Bare koordinatoren (eller appen etter admin-sjekk, uten agentnøkkel) kan registrere svar; kontrolløren
   og koordinatoren kan stille spørsmål. Regelteksten er det valgte svaret pluss eventuell merknad.
5. **Virkning.** Når svaret registreres, settes de tilknyttede oppgavene som fortsatt er blokkert, i gang
   igjen med svaret i `payload.clarifications` (samme vei som del 1, nå via felles hjelpefunksjon).
   Gjeldende regler følger med `claim_task`, `get_task` og `get_ingredient` (`rules`) når virkeområdet
   treffer, og kan søkes med `list_clarifications`. Kan reglene ikke leses, lykkes kallet likevel, uten
   regler og med `rulesUnavailable: true`.
6. **Innsyn.** Admin-forsiden og menyen viser antall åpne spørsmål, og `/admin/sporsmal` viser spørsmålene
   med anbefaling og svarvalg, og avgjørelsene agentene følger. Ingen ny adminprosess: siden er et svar-
   og innsynspunkt, ikke en kø repo-eier må arbeide seg gjennom.

Reglene er arbeidsinstrukser til agentene. De endrer aldri tall direkte: numeriske verdier kommer fortsatt
fra kildene gjennom koden (prinsipp 9), og alle porter (kildepolicy, validering, kontroll) gjelder som før.

## Konsekvenser

- Samme faglige spørsmål stilles én gang, og svaret gjelder for alle oppgaver innenfor virkeområdet.
- Repo-eier ser hva som venter, med anbefaling, og kan svare med ett trykk.
- Et feil eller for bredt virkeområde kan gi en regel der den ikke hører hjemme. Motvekt: minst ett
  avgrensende felt, innsnevring ved svar, og koordinatoren kan avvikle en regel (`close_clarification`).
- Svar gitt i appen lagres som «Administrator i appen» uten e-post (personvern); svar via koordinatoren
  lagres med det koordinatoren oppgir.
