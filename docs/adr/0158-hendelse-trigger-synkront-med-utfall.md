# ADR 0158: Hendelse-trigger avventes synkront og viser utfallet til admin

- Status: Vedtatt
- Dato: 2026-07-03
- Erstatter/justerer: ADR 0155 (hendelse-trigget agent-kjøring) sin `after()`-variant.

## Kontekst

ADR 0155 la admin-innsending til å varsle Routinens «kjør nå»-API best-effort. For å unngå at et
tregt/nede trigger-endepunkt forsinker admin, ble varselet lagt i `after()` (kjør etter at responsen
er sendt). I praksis virket det ikke: repo-eier satte opp API-trigger + Vercel-miljøvariabler +
redeploy, men Routinen ble aldri trigget – heller ikke etter hard refresh.

To problemer:

1. **`after()` er upålitelig på Vercel for denne bruken.** Post-respons-arbeid kan bli fryst/forkastet
   når serverless-funksjonen avsluttes etter at responsen (her: en `redirect`) er sendt. Varselet ble
   dermed aldri utført.
2. **Ingen tilbakemelding.** Admin (ikke-teknisk, CLAUDE.md) hadde ingen måte å se OM varslingen
   virket – utfallet lå kun i Vercel-funksjonsloggen, som er utenfor admins verden.

## Beslutning

`createRecipeSubmission` **avventer** nå `triggerPipelineRun` (i stedet for `after()`), ETTER at
innsendingen er trygt lagret. Varselet er fortsatt best-effort og aldri blokkerende i praksis:
helperen kaster aldri og har en 5 s timeout, så verste fall er et par sekunder ekstra på innsending
når endepunktet henger – akseptabelt for en «reager snart»-flyt, og bare når noe faktisk er galt.

Utfallet vises til admin i klartekst på «Ny oppskrift»-siden:

- `sent` → «… agenten er varslet om å starte snart.»
- `unconfigured` (ingen URL i miljøet) → «… behandles ved neste planlagte kjøring. (Automatisk
  «start nå»-varsling er ikke slått på i dette miljøet ennå …)»
- `failed` (endepunkt svarte feil / uåtbart) → «… varselet kom ikke fram (feil adresse eller tilgang)
  … behandles uansett ved neste planlagte kjøring.»

## Riktig request-kontrakt mot `/fire` (samme runde)

Diagnosen via `[pipeline-trigger]`-loggen viste at `ROUTINE_TRIGGER_URL` var riktig satt, men
endepunktet svarte **HTTP 400**. Årsak: forespørselen manglet det eksperimentelle
`/fire`-endepunktets påkrevde headere, og brukte feil body-felt. Rettet mot den dokumenterte
kontrakten (Claude Code Routines `/fire`, forskningsforhåndsvisning):

- La til `anthropic-beta: experimental-cc-routine-2026-04-01` (overstyrbar via `ROUTINE_TRIGGER_BETA`)
  og `anthropic-version: 2023-06-01`. Uten beta-headeren svarer endepunktet 400.
- Body sender nå `{"text": <begrunnelse>}` (feltet `/fire` faktisk leser, gis til Routinen ved siden av
  prompten) i stedet for `{"reason": …}`.
- `Authorization: Bearer <token>` (token `sk-ant-oat01-…`) beholdt; tokenet er nå påkrevd, ikke valgfritt.

## Konsekvenser

- **Varselet utføres faktisk** (ikke lenger avhengig av at `after()` overlever funksjonsavslutning).
- **Selv-diagnose i UI:** repo-eier ser umiddelbart om oppsettet virker, uten å lese serverlogger –
  «unconfigured» ⇒ miljøvariabelen når ikke deployen (feil scope / ikke redeployet); «failed» ⇒
  URL/token/kontrakt på Routine-siden er feil; «sent» ⇒ varslingen gikk fram.
- Ingenting går tapt uansett utfall: innsendingen ligger trygt i `recipe_submissions`, og Routinens
  tidsplan-trigger er fallback (ADR 0155-invarianten står).
- `[pipeline-trigger]`-loggingen (ADR 0156-oppfølgingen) beholdes som sekundær diagnose.
