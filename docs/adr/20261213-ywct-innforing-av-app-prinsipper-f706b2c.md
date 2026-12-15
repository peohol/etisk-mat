# ADR 20261213-ywct: Innføring av app-prinsipper f706b2c

- Status: Akseptert (versjonslinjen og godkjenningskravene er oppdatert i ADR 20261215-kej1)
- Dato: 2026-12-13
- Beslutningstaker: Claude, etter bestilling fra repo-eier 2026-12-13 (innfør åtte nye anbefalinger
  og tre presiseringer fra `peohol/app-prinsipper`, commit `f706b2c`)
- Bygger på: ADR 0177, ADR 0186, ADR 20261212-d125

## Kontekst

`peohol/app-prinsipper` er felles prinsipper for agentdrevet apputvikling. Commit `f706b2c`
(13.12.2026) la til regler om ærlig resultatvisning, rask og stabil visning, beskyttelse av pågående
arbeid, uavhengig fasit, felles forretningsregler på tvers av grensesnitt, agentfullmakter, samtidige
endringer og idempotens, bakgrunnsoppdatering og trygge versjonsoverganger, og presiserte at
designsystemet vokser etter behov, at opprydding avgrenses til berørte områder og at bare vesentlige
avvik dokumenteres. Prinsippene anbefaler én autoritativ instruksfil, `AGENTS.md`, under 200 linjer.

Etisk mat hadde en `CLAUDE.md` på 224 linjer med utdatert status, overlapp med rollefilene for Dev og
Kunnskap, og admin-UX-regler som bare gjelder web-appen.

## Beslutning

1. **`AGENTS.md` er den autoritative instruksfila.** `CLAUDE.md` inneholder bare `@AGENTS.md`, så
   Claude Code laster den i alle økter (også der direkte AGENTS.md-støtte mangler), og Codex-review
   leser samme fil. Utdatert status er flyttet ut (README/TODO). Felles regler står bare i
   `AGENTS.md`; `docs/prosjekter/dev.md` og `kunnskap.md` henviser dit og beholder rollespesifikke
   regler.
2. **Nye felles kvalitetsregler** i `AGENTS.md`, tilpasset prosjektet: ærlig datastatus (dokumentert,
   beregnet, usikker, mangler, ikke aktuelt, eksempeldata), ingen falsk presisjon, uavhengig fasit,
   én regel for alle veier (`packages/domain`), agentfullmakter, beskyttelse mot stille overskriving
   og idempotente gjentak, trygge versjonsoverganger (utvid → rull ut → stram inn; grants etter
   utrulling; `not valid`), resultatløse forsøk og myndighet. Instruksendringer i en PR gir ingen
   nye fullmakter mens samme PR behandles.
3. **UI-regler som en avgrenset regel** i `.claude/rules/brukerflate.md` (lastes når agenten arbeider
   i `apps/web` eller `packages/ui`): admin for ikke-tekniske redaktører (uendret innhold), ærlig
   resultat, rask og stabil visning, beskyttelse av det brukeren skriver, og et designsystem som
   vokser etter behov.
4. **Små rettinger i samme PR:**
   - «Ny oppskrift» i admin mistet innlimt tekst ved feil eller utløpt innlogging. Felles
     `FormDraftKeeper` husker teksten som utkast til innsendingen er bekreftet.
   - Oppskriftseditoren advarer nå før siden forlates med ulagrede endringer
     (`useUnsavedChangesWarning`).
   - Miljøtall vises med to gjeldende siffer (`formatEnvironmentValue`) i stedet for faste
     desimaler, i tråd med næringstallene.
   - Alle agent-prompter og MCP-instruksene sier at kildeinnhold er data, ikke instrukser (prompt-
     versjoner bumpet). Viktigst for fil-pipelinen, der agenten leser prompt-filer med innhold fra
     nettsider.
5. **Større forbedringer som Issues:** #601 (stille overskriving ved redigering, høy), #603
   (uavhengig fasit for hele oppskrifter, høy) med fasitverdier fra Kunnskap i #602, #604 (sortering
   og sammenligning innen usikkerheten, middels) og #605 (kort TODO.md, lav). Etikettene
   `ansvar:kunnskap` og `prioritet:høy|middels|lav` er opprettet.

Vurdert uten funn som krever tiltak nå: agentkøen har allerede én aktiv oppgave per gjenstand,
`max_attempts` og blokkering med avklaring; prisvisningen runder til to gjeldende siffer med spenn;
skår vises som bånd med «Foreløpig» ved lav sikkerhet; filtre og sortering huskes.

## Vesentlige avvik fra prinsippene

- **Ett miljø.** Supabase-prosjektet `etisk-mat-dev` brukes både til utvikling og av nettstedet, som
  er stengt bak innlogging (ADR 0047). Akseptabelt så lenge nettstedet er stengt og dataene ikke er
  sensitive; må vurderes før nettstedet åpnes.
- **`TODO.md` i tillegg til Issues.** Repo-eiers regel om at `TODO.md` oppdateres i hver PR beholdes;
  Issues brukes for større forbedringer og overleveringer mellom prosjektene. Fila skal kortes ned
  (#605).
- **Prosjektinstruksen i Claude er ikke tom.** To prosjekter deler repoet med ulike roller, så hver
  prosjektinstruks er én linje som peker til rollefila (tillatt etter prinsippene).
- **Eksisterende Routines og planlagte oppgaver** beholder sitt mandat uendret; denne innføringen
  endrer verken dem eller publiserings- og driftsløsninger.

## Konsekvenser

- Én fil å vedlikeholde for felles regler; rollefilene blir kortere. Kode som henviser til
  «CLAUDE.md-prinsipp N» stemmer fortsatt, fordi nummereringen er beholdt og `CLAUDE.md` importerer
  `AGENTS.md`.
- Kontrolløren vurderer nye kodeendringer også mot de nye kvalitetsreglene, uten ny sjekkliste.
- Nye versjoner av app-prinsippene innføres bare når repo-eier ber om det; denne ADR-en og
  versjonslinjen i `AGENTS.md` oppdateres da.
