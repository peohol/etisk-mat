# ADR 0117: Fase 3 (forts.) – `choose_match` for usikre ingrediens-matcher

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3, «bedre matching m/admin-valg»);
  ADR 0102/0103 (review-modell + apply-lag), ADR 0113 (`enter_data`), ADR 0115 (`borrow_data`).
  CLAUDE.md-prinsipp 1 (kilde), 9 (deterministiske tall).

## Kontekst

Apply-handlingskatalogen dekket inn datahull (`enter_data`/`borrow_data`), steg (`edit_steps`),
underoppskrift (`incorporate_subrecipe`), mengde (`set_quantity`) og fjerning (`remove`). Den siste
planlagte handlingen som gjensto var `choose_match` (ADR 0102): for en USIKKER ingrediens-match (lav
merge-confidence i kanoniseringen, eller flere plausible kandidater) skal admin kunne VELGE riktig
kanonisk ingrediens i stedet for å la en tvilsom auto-match stå.

`uncertain_ingredient_match` (issue-kind) og `choose_match` (handling, payload `{ matchedIngredientId }`)
fantes allerede i domeneskjemaet (ADR 0102) og i `needsStructured`, men handlingen var verken tilbudt,
effektuert eller eksponert i admin-UI-et.

## Beslutning

Denne ADR-en kobler på **resolusjons-halvdelen** (effektuering + UI), etter samme mønster som
`enter_data` ble bygd i to slices: apply-motor først, deteksjon som eget steg.

1. **Handlingsvalg** (`resolutionActionsForIssueKind`): `uncertain_ingredient_match` tilbyr nå
   `["choose_match", "dismiss", "requeue"]` (primær: `choose_match`).
2. **Apply-lag** (`planReviewResolutions`): en `choose_match`-beslutning re-nøkler linjens `ingredientId`
   til den valgte kanoniske ingrediensen; mengde/note/valgfri-felt beholdes uendret. `requeue` ⇒
   re-skåring mot den nye ingrediensens bevis (ny næring/miljø/pris/velferd). Hoppes over (uten å røre
   oppskriften) hvis linjen mangler, `matchedIngredientId` er tom, eller den er lik linjens nåværende id.
   Apply-laget er rent (ingen stores), så det validerer ikke at id-en finnes i korpuset – gjør den ikke
   det, faller kandidaten til `blocked_on_ingredients` ved re-skåring (eksisterende håndtering).
   **`stk`-masse nullstilles** ved re-nøkling: en kanonisk masse på en `stk`-linje er ingrediens-avhengig
   (standardvekt `gramPerPiece`) og gjelder den FORRIGE ingrediensen; uten nullstilling ville
   `resolveIngredientMassGrams` brukt den gamle massen (f.eks. løk skåret med hvitløk-gram). `g`/`ml` er
   ingrediens-uavhengige (ml→g slår opp tetthet på nytt) og beholdes (Codex P2).
3. **Admin-UI** (`ReviewIssueForm` + `resolveIssue`): et «Velg match»-felt (kanonisk ingrediens-id)
   bygger `structuredPayload: { matchedIngredientId }`. Foreløpig fritekst-id; en nedtrekksmeny med
   foreslåtte kandidater kommer når deteksjonen (neste slice) surfacer dem i issue-konteksten.
   **Gating:** `choose_match` KREVER re-skåring (setter alltid `requeue`), så `availableResolutionActions`
   filtrerer den bort sammen med `requeue` når kandidaten ikke kan re-inntas (ikke `needs_review`) – ellers
   ville en match-endring lukket issuet og endret oppskriften, men re-skåringen blitt nektet av statusen og
   etterlatt stale skårer (Codex P2).

## Konsekvenser

- Apply-handlingskatalogen er nå **fullstendig effektuert**: alle ni `ReviewResolutionAction`-verdier har
  en effektuering i `planReviewResolutions`. Admin kan løse en usikker match ende-til-ende (når issuet
  finnes).
- **Gjenstår (neste slice):** selve `uncertain_ingredient_match`-DETEKSJONEN. Kanoniseringen
  (`runCanonicalizeStep`) produserer per-ingrediens `mergeConfidence` + `decision`; en detektor må
  surface lav-confidence/needs_review-matcher (og kandidatlista) inn til `runReviewStep`, så issuet
  faktisk opprettes og UI-et kan vise en nedtrekksmeny i stedet for fritekst-id.
- **Gjenstår fortsatt (dypt):** den dype underoppskrift-aggregeringen (foreldrerett ← underoppskriftens
  skår, ADR 0114).

## Tillegg 2026-12-26: bekrefte en riktig kobling (#713)

En usikker kobling som er riktig, kunne ikke lukkes: `choose_match` med samme ingrediens ble avvist,
`dismiss` er ikke lov for en blokker, og en ny kjøring gir samme sikkerhet og dermed samme problem.

- **`choose_match` med ingrediensen linjen alt har, bekrefter koblingen.** Det er samme handling, samme
  rolle og samme uavhengige kontroll som før, så ingen får nye fullmakter. Bare
  `uncertain_ingredient_match` kan bekreftes. Den er nå også eneste handling for problemtypen.
- **Valget merkes på linjen** (`confirmedIngredientId`), både når ingrediensen bekreftes og når den byttes.
  Detektoren hopper over linjen så lenge merket er likt linjens ingrediens. Merket forsvinner ved ny
  standardisering, settes aldri av en modell og lagres ikke i databasen.
- **Valget er bundet til linjen det ble tatt for** (ingrediens og kildelinjer i `structuredPayload.line`).
  Problem-id-er bygger på posisjon, så en fjernet linje kan gi id-en til en annen linje. Da gjelder ikke
  valget: problemet kommer i køen igjen, og et nytt valg erstatter det gamle. Revisjonsloggen beholder begge.
- **Treffet fra kanoniseringen må gjelde linjens ingrediens.** Før ble det slått opp bare på posisjon, så en
  byttet ingrediens fikk den gamle sikkerheten, i strid med det ADR 0118 beskriver. Er en linje fjernet,
  brukes det minst sikre treffet på ingrediensen, så en usikker kobling ikke slipper unna.

## Tillegg 2026-12-26: sorten i kilden, og funn fra skeptikeren (#787)

`choose_match` kan ta med `variety`, sorten kilden navngir. Saken oppstår nå også når skeptikeren melder feil
kobling på en linje kanoniseringen var sikker på
([ADR 20261226-csfr](20261226-csfr-feil-ingrediens-og-manglende-linje-blir-saker-som-kan-rettes.md)).

## Tillegg 2026-12-28: alle avgjørelser er bundet til linjen (#943)

Problem-id-en er et linjenummer. Da hvitløken ble fjernet fra frikadellene, rykket smøret opp på persillens
plass, fikk den samme id-en og ble godtatt «etter smak» med persillens avgjørelse.

- **Alle handlinger på en ingredienslinje** lagres nå med `structuredPayload.line` (ingrediens og kildelinjer),
  ikke bare `choose_match`, `set_edible_weight` og `correct_from_source`.
- **Kjøringen lagrer `firstFoundAt` på problemet** når det er nytt på linjen, og kildelinjene i konteksten
  (`trackIssueLines`). Fant forrige kjøring samme problem på samme linje, følger tidspunktet med. Eldre
  avgjørelser uten `line` gjelder ikke når de er tatt før `firstFoundAt`.
- **Samme regel overalt:** `resolutionAppliesToIssue` avgjør både hva som ligger i køen, hva som kan avgjøres på
  nytt, og hva `apply-review-issues` tar i bruk. Planen sjekker i tillegg at linjen i oppskriften er den samme.
- En id som er brukt før, kan derfor avgjøres på nytt. Den gamle avgjørelsen står i revisjonsloggen.
