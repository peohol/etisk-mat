# ADR 0148: Blokker-bevisst overstyring av `needs_review`-oppskrifter

- Status: Akseptert
- Dato: 2026-07-01
- Relatert: ADR 0082 (oppskrifts-review-beslutninger i Supabase), ADR 0102/0103 (generalisert
  review-modell), ADR 0122 (audit/provenance for review), ADR 0072 (handlingsorientert admin-forside)

## Kontekst

Handlingsflaten for `needs_review`-oppskrifter (`/admin/pipeline/[candidateId]`) lot allerede admin
**godkjenne** (overstyre publiseringsgaten → publiser), **forkaste** og **rette** enkelt-problemer via
den generaliserte review-modellen (ADR 0102/0103). Men godkjenn-knappen var en skjult felle:

En godkjenning skriver en `RecipeReviewDecision` (approved), og `applyRecipeReviewsCli` publiserer da
oppskriftsutkastet direkte (`needs_review → reviewed → published`) **uten å kjøre publiseringsgaten på
nytt** – godkjenning betyr per definisjon «admin overstyrer gaten» (ADR 0082). Konsekvensen: en kandidat
med ÅPNE blokkere – f.eks. Falafel med to `ill_defined_quantity` (uspesifisert frityrolje/pitabrød),
eller Rød linsesuppe med `quantity_in_note` («1–2 ss» i notatet) – ville blitt publisert MED disse
manglene hvis admin trykket «Godkjenn for publisering». Det bryter akseptansekriteriet i
`docs/architecture/pipeline-admin-vision.md`: «Ingen publisert oppskrift med udefinert mengde, mengde i
fritekstnote … → alle slike stoppes til review.» UI-et ga null signal om at det fantes uløste blokkere.

## Beslutning

Overstyringen gjøres **eksplisitt, synlig og bekreftet** – ikke fjernet (repo-eier skal kunne overstyre),
men aldri ved et uhell:

1. **Ren domenehelper** `openBlockerIssues(issues)` = issues med severity `blocker` OG status `open` i
   selve issue-artefaktet. Gjenbrukes av både UI og server-action, så begge regner likt.

   **Viktig (Codex P1):** signalet leses fra artefaktets egen `status`, IKKE ved å trekke fra lagrede
   Supabase-resolusjoner. En godkjenning publiserer oppskriftsfila som den er (`applyRecipeReviews`),
   mens en lagret resolusjon (f.eks. `set_quantity`) først materialiseres i fila når `apply-review-issues`
   kjører og review-steget re-detekterer. Trakk vi fra ikke-anvendte resolusjoner, kunne admin lagre en
   løsning, se advarselen forsvinne, godkjenne og likevel publisere en ukorrigert oppskrift. Blokkeren
   forblir derfor synlig til fiksen faktisk er tatt i bruk (issue-artefaktet re-genereres uten den).
2. **UI (`/admin/pipeline/[candidateId]`):** når kandidaten har åpne blokkere, viser «Din vurdering» en
   advarsel som lister dem, anbefaler å løse dem og kjøre pipelinen på nytt, og bytter den grønne
   «Godkjenn for publisering» ut med en gul **«Overstyr og publiser likevel»** som krever en
   bekreftelsesdialog (`ConfirmSubmitButton`). Uten åpne blokkere er knappen uendret (grønn «Godkjenn»).
3. **Server-action (`decideRecipe`):** ved `approved` re-utledes åpne blokkere server-side (fil-issues ∪
   Supabase-resolusjoner). Finnes det åpne blokkere uten et eksplisitt overstyrings-signal, avvises
   godkjenningen (`blockers_open`) – defensivt mot stale/manipulerte skjemaer. Antall overstyrte blokkere
   føres i beslutningens notat, så den varige Supabase-raden + audit-loggen (ADR 0122) viser at
   oppskriften ble publisert tross uløste blokkere.

Ingen skjemaendring/migrasjon: overstyringen dokumenteres i det eksisterende `notes`-feltet på
`RecipeReviewDecision`.

## Konsekvenser

- Admin kan fortsatt overstyre gaten (repo-eier har siste ord), men bare bevisst og sporbart.
- Den vanlige, anbefalte veien (løs blokkere → kjør på nytt → ren publisering) løftes fram i UI-et.
- «Overstyr/forkast/rediger»-hullet fra ADR 0072 er nå tettet: rediger = per-problem-resolusjoner
  (ADR 0102/0103), forkast = `rejected`, overstyr = blokker-bevisst godkjenning (denne ADR-en).
- Avgrensning: warning-issues (ubrukt utstyr, manglende miljødata, kcal-skalering) stopper fortsatt ikke
  publisering og krever ingen overstyring – kun `blocker`-severity teller.
