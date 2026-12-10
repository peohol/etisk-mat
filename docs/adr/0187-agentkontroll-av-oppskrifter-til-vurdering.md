# ADR 0187: Agentkontroll av oppskrifter til vurdering (adminavvikling trinn D)

- Status: Akseptert
- Dato: 2026-12-10
- Relaterte: ADR 0082 (oppskrifts-review), ADR 0093 (tilbakeholdt for tynt grunnlag), ADR 0148
  (overstyring av blokkere), ADR 0177 (agent-API og agentkø), ADR 0181 (trinn C), ADR 0182
  (avklaringskø), ADR 0183 (sikkerhetskopi), [moderniseringsplanen](../plans/modernisering-2026-12.md)
  trinn D, [runbook](../runbooks/agent-api.md#oppskrifter-til-vurdering-trinn-d).

## Kontekst

En oppskrift som publiseringsgaten holder igjen, står i `needs_review` til en redaktør trykker
«Godkjenn» eller «Avvis» i `/admin/pipeline/[id]`. En oppskrift som er for tynn til noen skår, står i
`blocked_on_ingredients` (ADR 0093) uten noen vei ut annet enn ny data eller manuell CLI. Planen
(trinn D) skal erstatte redaktørens ja/nei med uavhengig agentkontroll og publiseringsgaten, etter
trinn A–C og verifisert sikkerhetskopi (ADR 0183, nattlig og testet).

Gaten holder bare igjen med konkrete blokkere (`evaluatePublication`). Å godkjenne en oppskrift i
`needs_review` er derfor alltid å overstyre gaten (ADR 0148).

## Beslutning

1. **Publisering bare gjennom gaten.** Agentene kan ikke godkjenne en oppskrift. En oppskrift
   publiseres når problemene er løst (trinn C), dataene er fylt (trinn A) og en ny kjøring består
   gaten. Mener en agent at en oppskrift bør publiseres tross gatens grunner, er det et spørsmål til
   redaksjonen (`raise_clarification`), ikke en agentbeslutning.
2. **Agentene kan foreslå å forkaste.** En `review_recipe`-oppgave (ny oppgavetype, migrasjon
   `20261210100000`) gjelder én oppskrift i `needs_review` eller `blocked_on_ingredients`.
   Kunnskapsagenten svarer `keep` (kan bli god nok, ingenting endres) eller `reject` med en fast grunn
   (`RecipeRejectionReason`): ingen mengder, duplikat, ikke en oppskrift, kilden kan ikke brukes,
   passer ikke. Fritekst står i begrunnelsen, aldri i grunnen.
3. **Koden sjekker det som kan sjekkes.** «Ingen mengder» krever at ingen ingredienslinje har mengde.
   «Duplikat» krever en annen publisert oppskrift (`duplicateOfRecipeId`, fil-id eller database-UUID fra
   søket, oversatt med samme uuidv5-bro som seedingen). Sjekken kjøres igjen når
   kontrollen godkjenner, mot oppskriften slik den er da.
4. **Uavhengig kontroll før lagring.** Forslaget går til en `quality_check` med
   `reviewWith: review_recipe_decision`. Godkjent forkasting lagres i `recipe_review_decisions`, samme
   tabell som admin bruker, med `insertIfAbsent`: en beslutning som finnes (redaktørens eller en
   tidligere), overskrives aldri. Lagringen er bundet til fingeravtrykket av oppskriftens filer
   (`stale_proposal` ved endring, ny oppgave i køen) og stoppes mens en kjøring pågår. Notatet starter
   med `[Agentkontroll: <grunn>]`, og `reviewed_by` viser forslagsstiller og kontrollør.
5. **Køen tar bare oppskrifter som er klare.** `enqueue_recipe_decision_tasks` legger inn oppskrifter
   uten beslutning, uten pågående kjøring, uten lagrede løsninger som ikke er innført (da gjelder ikke
   oppskriftsfila lenger; sjekkes også ved lagring, `awaiting_rerun`) og uten problemer trinn C kan løse.
   Trinn C går først.
   En oppskrift som er vurdert til `keep`, bindes til fingeravtrykket den ble vurdert på
   (`keptAtFingerprint` i oppgavens resultat) og legges ikke inn igjen før filene endres (ny kjøring
   eller nye løsninger). Ellers ville hver runde vurdert de samme oppskriftene på nytt.
6. **Beslutningen tas i bruk av neste kjøring.** `request_recipe_reruns` tar også med oppskrifter med
   en beslutning som ikke er tatt i bruk, og ber Routinen kjøre `apply-recipe-reviews`. Den forkaster nå
   også en tilbakeholdt oppskrift (`blocked_on_ingredients → rejected`, tillatt i statusmaskinen); en
   godkjenning av en tilbakeholdt oppskrift hoppes over, siden den ikke har noen skår.
7. **Admin beholdes til piloten er verifisert.** Redaktørens «Godkjenn»/«Avvis» står som før. Den
   erstattes av innsyn (hva agentkontrollen har avgjort, og hvorfor) i en egen PR etter piloten, slik
   det ble gjort for trinn A.

## Konsekvenser

- Oppskrifter som aldri kan bli gode nok (f.eks. Stekt ris, der kilden ikke oppgir én eneste mengde),
  kan ryddes ut uten redaktøren, med en sporbar, kontrollert grunn.
- Ingen agent kan publisere noe gaten ikke slipper gjennom. Overstyring forblir et menneskelig valg.
- En forkastet oppskrift arkiveres som `RejectedCandidate` (manual) og vurderes ikke på nytt fra samme
  kilde-URL. Den kan gjenopprettes fra arkivet og git-historikken.

## Tillegg (2026-12-10): status i fingeravtrykket

Piloten viste at kjøringslåsen (ADR 0181) ble stående etter at kjørings-PR-en for Stekt ris var merget:
forkasting endrer bare kandidatens status, ikke oppskriften eller problemlista, så fingeravtrykket var
likt før og etter. Fingeravtrykket tar nå med kandidatens status. En statusendring regnes dermed som en
endring av filene, både for kjøringslåsen, `stale_proposal` og `keep`-bindingen.
