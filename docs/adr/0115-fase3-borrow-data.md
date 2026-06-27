# ADR 0115: Fase 3 (del 5) – `borrow_data` + `missing_nutrition`-deteksjon

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3); ADR 0102/0103 (review-modell
  + apply-lag), ADR 0111 (datahull-deteksjoner), ADR 0113 (`enter_data` + admin-bevis-laget). CLAUDE.md-
  prinsipp 1 (kilde), 5 (confidence), 9 (deterministiske tall).

## Kontekst

Den siste apply-handlingen som gjensto var `borrow_data` (ADR 0102): for en ingrediens som mangler
næring, kan admin LÅNE næringen fra en lignende ingrediens (analog) i stedet for å taste inn hver verdi
manuelt. For at handlingen skal ha noe å virke på, manglet også selve `missing_nutrition`-deteksjonen
(Fase 2 dekket miljø/pris/velferd, men ikke næring).

## Beslutning

1. **`missing_nutrition`-deteksjon** (`detectMissingNutritionReviewIssues`): samme mønster som
   miljø/pris (ADR 0111) – en reell ingredienslinje uten næringsbevis, gated på «source-active» (kun når
   en næringskilde faktisk gir data for retten) for å unngå støy. `warning`. Wires i `runReviewStep`.
2. **`borrow_data`** (apply-lag): for et `missing_nutrition`/`borrowed_nutrition`-issue oppgir admin
   id-en til en kilde-ingrediens (i `freeText`). Apply-laget legger et lån-ønske i
   `plan.borrowNutritionRequests` (kan ikke låne fra seg selv); `requeue` ⇒ re-skåring.
3. **Bygging av lånte bevis** (`buildBorrowedNutritionEvidence`, domene): apply-CLI-et slår opp kilde-
   ingrediensens næringsbevis (krever stores) og re-nøkler hvert SKÅRBART helse-bevis til mål-
   ingrediensen med **bevart kilde** (provenance), men **lavere confidence** (maks 0,4, ≤ 60 % av
   originalen – analog usikkerhet) og tydelig «lånt»-merking i `notes`. Deterministisk id ⇒ idempotent.
   Persisteres som admin-bevis (samme lag som `enter_data`), så det teller i skåringen.
4. **UI**: `missing_nutrition` tilbyr `enter_data` ELLER `borrow_data`; `borrowed_nutrition` tilbyr
   `borrow_data`. Review-skjemaet får et «Lån data»-felt (kilde-ingrediens-id) – med eget feltnavn
   (`borrowSourceId`) for å unngå navnekollisjon med enter_data sin `freeText` (begge tilbys for næring).

## Konsekvenser

- Apply-laget effektuerer nå HELE den planlagte handlingskatalogen (sett mengde, fjern, rett steg, legg
  inn data, flett inn underoppskrift, lån næring + avvis/kjør-på-nytt). Admin kan løse de aller fleste
  review-funn ende-til-ende.
- Lånt næring er kildebelagt (bevart provenance) og ærlig merket med lav confidence – i tråd med
  prinsipp 1/5. Kilde uten skårbar næring gir en tydelig advarsel (intet lånt), men issuet løses
  (admins beslutning er tatt).
- **Gjenstår (dypt, utenfor apply-handlingene):** den dype underoppskrift-aggregeringen (ADR 0114),
  intaket av `recipe_submissions` gjennom pipelinen (ADR 0110), og `choose_match` for usikre
  ingrediens-matcher (krever at `uncertain_ingredient_match` detekteres).
