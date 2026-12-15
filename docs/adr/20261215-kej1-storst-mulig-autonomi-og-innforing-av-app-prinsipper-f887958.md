# ADR 20261215-kej1: Størst mulig autonomi og innføring av app-prinsipper f887958

- Status: Akseptert
- Dato: 2026-12-15
- Beslutningstaker: Peder (repo-eier), uttrykkelig beslutning i Dev-prosjektet 2026-12-15 om å endre
  agentfullmakter, kontrollørmandat og godkjenningskrav for Dev og Kunnskap
- Bygger på: ADR 20261213-ywct, ADR 20261212-d125, ADR 0177, ADR 0182, ADR 0186, ADR 0190

## Kontekst

`peohol/app-prinsipper` commit `f887958` (15.12.2026) sier at en bestilt implementering normalt
omfatter ferdigstilling, uavhengig kontroll, sammenslåing og ordinær utrulling; at størrelse, nye
funksjoner og UI-endringer ikke i seg selv krever menneskelig godkjenning; at en avklart beslutning
ikke legges frem på nytt; og at en forespørsel om godkjenning skal vise til en konkret regel,
beslutning eller teknisk sperre. Prosjektene skal rydde i lokale godkjenningskrav.

Etisk mat hadde godkjenningskrav spredt over `AGENTS.md`, `dev.md`, `kunnskap.md` og runbooken for
agent-API-et, delvis overlappende og vage: «endringer repo-eier bør teste i UI først; da ber du om
test og venter på klarsignal», «følg eksisterende krav til menneskelig UI-/produktaksept»,
«vesentlige risikoendringer», «vent på uttrykkelig godkjenning der en slik er påkrevd» og «spør ved
vesentlig usikkerhet». Peder ba om størst mulig autonomi, også for sammenslåing.

## Beslutning

1. **Én liste over godkjenningskrav** i `AGENTS.md`, «Mandat og godkjenning». Rollefiler, runbooks og
   maler viser dit og legger ikke til egne krav.
2. **En bestilling er hele leveransen:** ferdigstilling, uavhengig kontroll, merge og ordinær
   utrulling (Vercel og DEV-migrering) uten nytt ja, med mindre bestillingen sier noe annet.
3. **Fjernet** som godkjenningskrav: UI-test og klarsignal fra Peder før merge; generell «menneskelig
   UI-/produktaksept»; spørsmål ved «vesentlig usikkerhet»; ny godkjenning etter retting når grunnlaget
   ikke er endret. **Innsnevret**: «vesentlige risikoendringer» og «sikkerhetsporter» er erstattet av
   konkrete punkter (vesentlig risiko utenfor bestillingen; svekket sikkerhet, tilgang eller personvern;
   destruktive, irreversible eller særlig risikofylte dataoperasjoner). Agentene gjør
   selv funksjonell og visuell kontroll, og ordinære, bakoverkompatible migrasjoner med lav risiko
   kjøres autonomt.
4. **Beholdt** (bare Peder avgjør): normative vekter, faglige prinsipper og metodeendringer;
   uavklarte vesentlige produkt- og designvalg og vesentlige avvik fra vedtatt plan; nye
   agentfullmakter og nøkler, nye eksterne tjenester, nye kilder i kilderegisteret og betydelige nye
   kostnader; vesentlig risiko utenfor bestillingen; svekket sikkerhet, tilgang eller personvern (også
   åpning av nettstedet); destruktive, irreversible eller særlig risikofylte dataoperasjoner
   (inkludert ikke bakoverkompatible migrasjoner med vesentlig risiko) og publisering utenom
   publiseringsporten. Kildegrunnlag,
   etterprøvbarhet, faglig kontroll og publiseringsporten er uendret. Routines og planlagte oppgaver
   beholder sitt mandat.
5. **Kunnskap** avgjør selv kildearbeid blant godkjente kilder, standardisering, produktkoblinger,
   stedfortredere og konkrete faglige vurderinger innen vedtatt metode og avgjorte regler.
   Koordinatoren svarer blokkerte oppgaver som kan løses etter gjeldende regler, og nevner regelen;
   bare nye faglige prinsipper, normative vekter og metodeendringer går til Peder. Beskrivelsene av
   `answer_blocked_task` og `raise_clarification` i agent-API-et sier det samme.
6. **Forespørsler om godkjenning** angir kravet (nummer i lista), den uavklarte beslutningen eller den
   bekreftede tekniske sperren, og anbefalingen.
7. Versjonslinjen i `AGENTS.md` peker til `f887958`.

Ingen ny obligatorisk kontrollrutine er innført. Denne endringen ble selv kontrollert og slått
sammen etter reglene på `main` da PR-en ble behandlet, med Peders uttrykkelige ja.

## Vesentlige avvik fra prinsippene

Uendret fra ADR 20261213-ywct (ett Supabase-miljø, `TODO.md` i tillegg til Issues, én pekerlinje i
hver prosjektinstruks, Routines beholder mandatet). I tillegg: nye kilder i kilderegisteret krever
fortsatt Peders ja, fordi lisens- og bruksrettsvurdering er en juridisk risiko
(`docs/source-policy/source-approval-policy.md`).

## Konsekvenser

- Bestilte UI-endringer og nye funksjoner slås normalt sammen etter uavhengig kontroll uten at Peder
  tester først. Peder kan be om å se en bestemt PR før merge; da lages en forhåndsvisning (ADR 0186).
- Færre spørsmål til Peder, men hvert spørsmål viser hvilket krav det gjelder.
- Kontrolløren holder tilbake en PR bare ved et gjenstående krav på lista og skriver hvilket.
