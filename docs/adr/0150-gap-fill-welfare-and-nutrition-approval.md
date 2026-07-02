# ADR 0150 – «Fyll hull»-godkjenning for dyrevelferd og næring

- Status: akseptert
- Dato: 2026-07-02
- Kontekst-ADR-er: 0130/0131 (deklarativt datalån, DB∪seed live), 0136/0138 (kildedyr-styrt
  dyrevelferd + klassifisering), 0147 (gap-fill-agent), 0149 (live admin-bevis + intuitiv gap-fill-
  godkjenning), samt CLAUDE.md-prinsippet «Admin-flatens UX» (ikke-teknisk admin).

## Kontekst

ADR 0149 gjorde «fyll hull»-godkjenningen intuitiv for PRIS og MILJØ: admin trykker «Godkjenn og
legg inn» i `/admin/gap-fill`, og den deterministiske, kildebelagte verdien lagres LIVE som
`EvidenceItem`-er i `ingredient_admin_evidence`, som skåringen union-er inn. De to gjenstående
dimensjonene – DYREVELFERD og NÆRING – ble bevisst holdt utenfor den lista, fordi de IKKE fylles
riktig som et `enter_data`-bevis:

- **Dyrevelferd** er en egenskap ved KILDEDYRET (ADR 0136), ikke et skalartall. Systemet har
  allerede et eget, deterministisk spor: kildedyr-registeret (`ingredient_welfare_sources`), der
  velferds-skåren beregnes fra dyrets rubrikk.
- **Næring** for en EKSISTERENDE ingrediens skal ikke skrives som et nytt korpus-innslag
  (nærings-innhentingen avleder en ny id fra matvaren, se nærings-vakten i ADR 0147 slice 4a). Den
  riktige veien er kanonisering/DATALÅN (ADR 0130): ingrediensen «låner» næring fra en svært lik
  ingrediens.

Denne ADR-en fastsetter hvordan begge godkjennes fra den SAMME intuitive flaten uten å bryte
admin-UX-prinsippet.

## Beslutning

### 1. Dyrevelferd: ett klikk skriver kildedyret til det eksisterende registeret

Gap-fill-agentens oppslagsnøkkel (`lookupKey`) for velferd ER kildedyret (ADR 0147/0138). Et
velferds-forslag vises nå i `/admin/gap-fill` i klartekst: «‹X› mangler dyrevelferd. Dyrevelferd
følger dyret ingrediensen kommer fra. Systemet foreslår: ku (kumelk).» «Godkjenn og legg inn»
ruter i `approveGapFill` til den EKSISTERENDE, vakt-sikrede `saveWelfareSource` (ADR 0136/0131-
speil), som lagrer klassifiseringen i `ingredient_welfare_sources` – IKKE som et
`ingredient_admin_evidence`-bevis. Deretter lukkes hintet (best-effort).

Alle de eksisterende vaktene gjenbrukes uendret: kun kvalifiserte animalske ingredienser, ikke-
norske meieriprodukter (f.eks. parmesan) avvises, og oppslagsnøkkelen må være et gyldig kildedyr
(`WelfareSourceAnimal`). For at admin ALDRI skal se en «Godkjenn og legg inn»-knapp som ville feilet
på klikk, filtreres review-lista med SAMME kvalifiserings-regel som godkjenningen: en ny, delt
`isEligibleWelfareIngredient`/`eligibleWelfareIngredientIds` (`data/welfare-source-eligibility.ts`,
gjenbrukt av kildedyr-admin OG gap-fill-lista) fjerner forslag for ikke-animalske ingredienser,
utenlandsk meieri og ukjente id-er før de rendres. «Usikker»/ugyldig kildedyr filtreres også bort.
Skåringen plukker opp den nye DB-raden LIVE via `loadActiveWelfareExpansion`
(DB∪seed per forespørsel), så hullet forsvinner umiddelbart – uten deploy. Prinsipp 9 er bevart:
velferdstallet er deterministisk fra rubrikken; admin velger kun å bekrefte dyret.

### 2. Næring: peker til datalån, ikke ett-klikks auto-fyll

Næring fylles ikke med ett klikk her. Agentens nærings-forslag er et TEKST-treff mot en
Matvaretabellen-vare – ikke et bevis på at to ingredienser er «like nok» til å dele næring. Å
avgjøre likheten (som limesaft ← sitronsaft) er en menneskelig vurdering (ADR 0130), ikke noe et
maskin-treff kan gjøre. Derfor vises nærings-hull i en egen seksjon «Mangler næringsinnhold» som
en PEKER i klartekst: «‹Kesam› mangler næringsinnhold. Næringsinnhold fylles ved å la ingrediensen
låne fra en svært lik ingrediens … på siden ‹Datalån mellom ingredienser›.» Med et hint om hvilken
vare systemet fant som ligner, en knapp «Sett opp næringslån» → `/admin/data-borrow`, og «Ikke nå».

**Valg av retning (ADR 0147-oppfølging):** repo-eier-avklaring var utilgjengelig i økten
(verktøyfeil). Blant tre alternativer (ett-klikks auto-lån fra treffet / peker til datalån /
utelat helt) er PEKER-varianten valgt fordi den er den enkleste ÆRLIGE løsningen: den beholder
likhets-vurderingen hos mennesket (ADR 0130), navngir konkret hvilke ingredienser som mangler
næring, og router til riktig flate på dagligdags norsk. Auto-lån ble forkastet fordi det ville
behandle et maskin-treff som en likhets-vurdering (svakere provenans). Repo-eier kan styre dette
om i review / UI-test.

### 3. «Løst»-deteksjon per dimensjon

Et forslag faller av review-lista når hullet er løst, målt på SAMME live-data som ingredienssiden:
- **velferd** – en DB-rad finnes i `ingredient_welfare_sources` for ingrediensen.
- **næring** – et datalån med `nutritionFromId` finnes for ingrediensen.
- (pris/miljø – et admin-bevis finnes, som før, ADR 0149.)

Skjuling («Ikke nå») bruker samme `dismissGapFill` (hint → `dismissed`) for alle dimensjoner.

## Konsekvenser

- Ingen nye tabeller/migrasjoner: velferd gjenbruker `ingredient_welfare_sources`, næring peker
  til den eksisterende datalån-flaten. Ingen ny skåre-sti – begge dimensjonene har allerede sine
  DB∪seed live-utvidelser (`loadActiveWelfareExpansion` / `loadActiveBorrowExpansion`).
- `buildGapFillReviewItems` dekker nå pris/miljø/velferd; en ny ren `buildNutritionGapPointers`
  bygger nærings-pekerne. Begge er rene og testet.
- `approveGapFill` ruter velferd til `saveWelfareSource` (gjenbruk av vaktene), pris/miljø
  materialiserer som før (ADR 0149).
- Næring lukkes nå automatisk fra hint-køen når et NÆRINGSLÅN opprettes: `saveDataBorrow`
  (`/admin/data-borrow`) lukker nærings-hintet best-effort etter vellykket lagring – speiler
  mønsteret i `approveGapFill`. Lukkingen blokkerer aldri lagringen (lånet er allerede lagret; en
  gjenliggende hint-rad er kun kosmetikk), og `saveDataBorrow` revaliderer nå også `/admin/gap-fill`
  og `/admin/gaps` slik at «fyll hull»-køen oppdateres umiddelbart. (Historisk: dette ble tidligere
  bevisst utelatt fordi datalån-flaten ikke eier hint-køen; det er nå strammet.)
