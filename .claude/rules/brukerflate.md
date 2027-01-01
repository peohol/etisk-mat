---
paths:
  - "apps/web/**"
  - "packages/ui/**"
---

# Brukerflate (web og admin)

Gjelder alt UI-arbeid i `apps/web` og `packages/ui`, i tillegg til [AGENTS.md](../../AGENTS.md).

## Admin er for en ikke-teknisk innholdsredaktør (ufravikelig)

Admin-brukeren redigerer oppskrifter og ingredienser. Hen er ikke utvikler eller systemeier og har
ingenting med Claude Code, GitHub, terminalen, Supabase eller pipelinen å gjøre; alt slikt skjer i
bakgrunnen.

- Dagligdags norsk og høyt abstraksjonsnivå: det skal være klinkende klart hvilket problem som skal
  løses og hvilke valg man har.
- Ingen sjargong eller interne begreper: ikke «oppslagsnøkkel», «fixtures», «P&N»,
  dimensjonskoder, «provenance», «materialisere», run-typer, filnavn e.l. Bruk «pris»,
  «klimaavtrykk», «kilde», «foreslått verdi».
- Aldri be admin gjøre en teknisk operasjon. En handling fullføres med ett klikk, og systemet
  ordner resten.
- Tydelige knapper («Godkjenn», «Avvis»), kort forklaring av hva som skjer og synlig bekreftelse.
- Admin er en del av appen, ikke en loggkonsoll: samme designsystem, og tilgang håndheves på
  serveren (skjulte knapper er ikke tilgangskontroll).

## Vis resultatet ærlig

- Vis hva som er gjort, hva resultatet betyr og forbehold som påvirker bruken. Skill kladd fra
  publisert, forslag fra vedtak og «ukjent» fra «finnes ikke» (se «Ærlig datastatus» i AGENTS.md).
- Gi aldri inntrykk av at en handling er fullført eller et tall gyldig når det ikke er det. Delvise
  summer merkes («minst», «ca.», manglende ingredienser nevnt).
- Tall formateres med de felles hjelperne: `lib/format-quantity.ts` (to gjeldende siffer),
  `lib/format-price.ts` (pris og spenn) og `score-logic.ts` i `packages/ui` (bånd og sikkerhet).

## Rask og stabil

- Gi rask respons. Vis data som allerede er lastet med en gang og oppdater i bakgrunnen når det er
  trygt; si fra når utdaterte data kan påvirke et valg.
- Behold filtre, sortering, åpne seksjoner og rulleposisjon når brukeren kommer tilbake (filtre og
  sortering huskes i preferansene). Unngå blinking og full omlasting; resten av siden skal kunne
  brukes mens én del oppdateres.

## Bare egne skript og kilder

Nettleseren stopper alt som ikke står i `apps/web/src/lib/content-security-policy.ts`: innebygde
`<script>` uten nonce, og skript, bilder, skrifter og kall til andre nettsteder. Åpne bare for akkurat
det som trengs, og kjør `innholdssikkerhet.spec.ts`.

## Beskytt det brukeren holder på med

- Utfylt tekst skal overleve feil, nettbrudd, utløpt innlogging og navigasjon. Bruk de felles
  delene: `FormDraftKeeper` (husker et skjema som utkast til det er sendt inn) og
  `useUnsavedChangesWarning` (advarer før man forlater siden med ulagrede endringer).
- Vis tydelig når noe ikke er lagret. Bekreftelsesdialog bare ved reell risiko for tap.
- Lagring skal ikke stille overskrive en nyere versjon (se «Beskytt arbeid og data» i AGENTS.md).

## Design

- La designsystemet vokse etter faktiske behov: gjenbruk komponenter, farger, typografi, avstander
  og mønstre i `packages/ui`, `globals.css` og `app/admin/_components`. Ingen nesten like varianter.
- Mobil først, god kontrast, tastaturnavigering, synlig fokus og store nok trykkflater. Viktig
  informasjon skal ikke bare formidles med farge, og ikoner trenger et tilgjengelig navn.
- Lite tekst, få varsler og modaler; det viktigste først, valgfrie detaljer bak trekkspill.
- Bruk `/frontend-design` ved vesentlige UI-oppgaver. Prøv selv brukerflyten på mobil- og
  skjermbredde, og sjekk at siden viser det faktiske resultatet.
