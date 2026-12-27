# Sikkerhetskopi og gjenoppretting av databasen

Gjelder Supabase-prosjektet `etisk-mat-dev` (`ipufkltrhthhakkyncnw`), som er eneste miljø og det
appen kjører mot. Beslutning: [ADR 0183](../adr/0183-uavhengig-sikkerhetskopi-med-gjenopprettingstest.md).

## Hva som tas vare på

| Kopi | Hvor | Hvor lenge | Hva den dekker | Testet |
|---|---|---|---|---|
| Supabase daglig kopi | Supabase (dashbordet → Database → Backups) | 7 dager (Pro-plan) | Hele databasen, **ikke** bilder. Forsvinner hvis prosjektet slettes. | Nei (Supabase sitt ansvar) |
| Nattlig GitHub-kopi | Kryptert artefakt i workflowen «Sikkerhetskopi av databasen (nattlig)» | 30 dager | Roller, skjema, alle data og alle filer i Storage | Ja, hver natt (se under) |
| Kopi før sletting | Samme workflow, kalt fra `reset-recipe-catalog` og `reset-and-seed-dev-corpus` | 30 dager | Som over | Ja |

Koden (migrasjoner, korpus, kildesnapshots) ligger i git og trenger ingen egen kopi.

## Slik testes kopien hver natt

`.github/workflows/backup-supabase-dev.yml` tar kopien (kun lesing), krypterer og lagrer den, åpner
den krypterte fila igjen med en engangsnøkkel, starter en midlertidig Supabase-database **på GitHub-maskinen**, gjenoppretter kopien der med `supabase/backup/restore.sh`, og
kontrollerer med `supabase/backup/verify-restore.sh` at:

1. skjemaet er identisk med kopien (tabeller, funksjoner, rettigheter, RLS),
2. hver tabell har like mange rader som i kopien,
3. hver fil (bøtte, sti, størrelse) stemmer med `storage.objects`.

Det ekte prosjektet røres aldri. En rød kjøring betyr at kopien ikke kan stoles på: se loggen, rett og
kjør på nytt. Steg 3 kan i sjeldne tilfeller feile fordi et bilde ble lastet opp mens kopien ble tatt;
kjør da på nytt.

Bare én kopi tas om gangen. Venter flere kjøringer samtidig, avbryter GitHub den eldste ventende. Er
det kopien før en sletting som ble avbrutt, stopper slettingen uten å ha gjort noe: kjør den på nytt.

**Kjøre manuelt (agent):** `gh api -X POST repos/peohol/etisk-mat/actions/workflows/backup-supabase-dev.yml/dispatches -f ref=main`.
Kjøringen og artefaktene kan leses med `gh api repos/peohol/etisk-mat/actions/runs/<id>` og `.../artifacts`.

## Nøkkelen til kopiene

Kopiene låses med den offentlige nøkkelen i `scripts/kryptering/mottaker.txt`. Bare den hemmelige nøkkelen
åpner dem. Den ligger i prosjektmappa til Etisk mat Dev, `.hemmelig/sikkerhetskopi.nokkel`, og skal aldri
skrives i repoet, en PR, en logg, en tråd eller en GitHub-hemmelighet.

- **Åpne en kopi:** last ned artefaktet, pakk ut zip-fila, og kjør
  `bash scripts/kryptering/dekrypter.sh <kopi>.tar.gz.age <nøkkelfil> <målmappe>`. Slett den åpnede kopien
  etter bruk. Nedlasting av artefakter går via `productionresultssa<tall>.blob.core.windows.net`, som er sperret
  i prosjektets skymiljø; verten GitHub viser i feilmeldingen, må tillates i miljøets nettverksinnstillinger
  før en agent kan hente en kopi. Samme kommando åpner testrapporten `playwright-report`.
- **Bytte nøkkel** (mistet eller på avveie): lag en ny med `age-keygen -o <fil>`, legg den på samme sted, bytt
  linja i `mottaker.txt`, og prøv å åpne neste kopi med den nye. Behold den gamle nøkkelen til de siste kopiene
  den åpner, er slettet (30 dager). Er nøkkelen på avveie, slettes de gamle kopiene.
- Alt i en kjørings logg, oppsummering og artefakter må tåle å være offentlig. Nye workflows som skal lagre
  filer, bruker `.github/actions/lagre-kryptert`.

## Ved uhell: velg riktig vei

| Situasjon | Vei |
|---|---|
| Mye er ødelagt, og det skjedde for under 7 dager siden | **A: Supabase-kopi** (Peder, ett klikk) |
| Noen få rader/tabeller er feil eller slettet | **B: Hent tilbake enkeltrader** fra GitHub-kopien (agent) |
| Prosjektet er slettet, eller uhellet er eldre enn 7 dager | **C: Nytt prosjekt** fra GitHub-kopien (agent + Peder) |
| Bilder er slettet | Filene ligger i GitHub-kopien under `storage/<bøtte>/…`; åpne kopien og last dem opp igjen (agent) |

### A: Gjenopprett fra Supabase sin daglige kopi (Peder)

Hele databasen settes tilbake til slik den var da kopien ble tatt. Alt som er endret etter det, går
tapt, og siden er nede noen minutter. Bilder påvirkes ikke.

1. Gå til <https://supabase.com/dashboard/project/ipufkltrhthhakkyncnw/database/backups/scheduled> og logg inn.
2. Du ser en liste med datoer (én per dag, de siste 7). Finn den siste datoen **før** uhellet skjedde.
3. Trykk **Restore** på den linjen. Les advarselen og bekreft.
4. Øverst i dashbordet står det at prosjektet gjenopprettes. Vent til det står at det er ferdig
   (for oss trolig under 10 minutter). Du får også en e-post.
5. Åpne etiskmat.no og sjekk at oppskriftene vises. Si fra i prosjektet at gjenopprettingen er gjort,
   så sjekker en agent resten.

### B: Hent tilbake enkeltrader (agent)

1. Last ned siste gode artefakt fra workflowen og åpne det (se «Nøkkelen til kopiene»).
2. Start en lokal Supabase (`supabase init --yes && supabase start`) og kjør
   `bash supabase/backup/restore.sh postgresql://postgres:postgres@127.0.0.1:54322/postgres <mappe>`.
3. Finn radene som skal tilbake i den lokale kopien, lag en migrasjon eller et avgrenset skript som
   setter dem inn igjen, og kjør det mot DEV etter vanlig PR-flyt. Skriv aldri over nyere data uten
   at det er avklart.

### C: Nytt prosjekt fra GitHub-kopien (agent + Peder)

Peder må opprette prosjektet (det koster penger og krever innlogging). Agenten gjør resten.

Først åpner agenten kopien (se «Nøkkelen til kopiene»).

1. **Peder:** Gå til <https://supabase.com/dashboard/new>, velg organisasjonen «apper», gi prosjektet
   et navn (f.eks. `etisk-mat`), velg region **Stockholm (eu-north-1)**, lag et databasepassord og
   trykk **Create new project**. Vent til prosjektet er klart. Trykk så **Connect** øverst, velg
   **Session pooler**, kopier adressen, sett inn passordet der det står `[YOUR-PASSWORD]`, og lim den
   inn i GitHub-hemmeligheten `SUPABASE_DB_URL` (som i
   [migreringsrunbooken](migrate-supabase-agent.md)). Gjør det samme for `SUPABASE_URL` og
   `SUPABASE_SERVICE_ROLE_KEY` (dashbordet → Project Settings → API).
2. **Agent:** `bash supabase/backup/restore.sh "$NY_DB_URL" <mappe>` (stopper hvis målet ikke er tomt)
   og deretter `bash supabase/backup/verify-restore.sh "$NY_DB_URL" <mappe>`.
3. **Agent:** Last opp filene fra `storage/` til samme bøtte og sti (service role), og sjekk antall mot
   `storage/manifest.tsv`.
4. **Agent/Peder:** Oppdater Vercel-miljøvariablene til det nye prosjektet og deploy på nytt.
   Innloggingsoppsettet i Supabase Auth må settes på nytt ([runbook](innlogging-med-engangskode.md)); brukerne
   beholder kontoene sine, men må logge inn igjen.

## Kjente begrensninger

- GitHub-kopien slettes etter 30 dager, og kan bare åpnes med den hemmelige nøkkelen.
- At hovednøkkelen passer til `mottaker.txt`, er prøvd (26.12.2026), og hver kjøring åpner den lagrede fila med en
  engangsnøkkel. En lagret kopi er ikke lastet ned og åpnet med hovednøkkelen, fordi nedlastingen er sperret.
- Vei C er beskrevet og testet lokalt, men ikke øvd mot et ekte nytt Supabase-prosjekt.
- Supabase-kopien (vei A) er ikke testet av oss; Supabase oppgir at den finnes for Pro-plan.
