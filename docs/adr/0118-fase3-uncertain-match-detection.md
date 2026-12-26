# ADR 0118: Fase 3 (forts.) – deteksjon av usikre ingrediens-matcher

- Status: Akseptert
- Dato: 2026-06-27
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3, «bedre matching m/admin-valg»);
  ADR 0056 (kanonisering), ADR 0102/0103 (review-modell), ADR 0111 (datadrevne deteksjoner),
  ADR 0117 (`choose_match`-apply). CLAUDE.md-prinsipp 9 (deterministiske tall).

## Kontekst

ADR 0117 koblet på apply-handlingen `choose_match` (admin velger riktig kanonisk ingrediens), men det
fantes ingen DETEKSJON som faktisk opprettet `uncertain_ingredient_match`-issuer – handlingen hadde
ingenting å virke på. Kanoniseringen (ADR 0056) produserer en `mergeConfidence` per ingredienslinje
(match mot eksisterende kanonisk ingrediens), men avgjørelsene ble forkastet etter steget; review-steget
(som kjører mye senere) hadde dem ikke.

## Beslutning

1. **Persistér PER-LINJE match-resultatet** (`CanonicalizationLineMatch[]`, nøklet på linjens POSISJON)
   som et eget fil-artefakt (`data/pipeline/canonicalizations/<candidateId>.json`), bygd deterministisk
   av kanoniserings-steget og skrevet av CLI-et (samme «steg skriver det det produserer»-mønster som
   skår/bevis). Ny `saveCanonicalizations`/`loadCanonicalizations` i `fileStores`. **Posisjonsnøkkel,
   ikke kanonisk id:** to ulike kildeingredienser kan matche SAMME kanoniske ingrediens med ulik
   confidence – en `Map` nøklet på kanonisk id ville skjult/over-blokkert den ene (Codex P1). Bygges fra
   originallinjene (før re-nøkling) joinet mot avgjørelsene per kilde-id, i oppskriftens rekkefølge.
2. **Les match-resultatene i review-steget** via en ny, valgfri lese-port `CanonicalizationStorePort.listFor`
   (asymmetrisk lese-port + free-function-skriving, som for bevis/skår). Join mot linjene EKSAKT per
   posisjon. Smale tester uten porten hopper deteksjonen over.
3. **Ny deterministisk detektor** `detectUncertainIngredientMatchReviewIssues` (domene, ren funksjon):
   `match_existing`-linjer med `mergeConfidence` under {@link UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD}
   (0,8) flagges. `create_new` flagges ikke (ny ingrediens, ikke en usikker MATCH). Eksempeldata-retter
   hoppes over (samme støy-hensyn som de andre datadrevne detektorene). Confidence/grunn/forbehold legges
   i issuets `context` for review-UI-et.
4. **`blocker`-alvorlighet** (ikke `warning`): en feilmatch skårer hele linjen mot feil ingrediens, og
   `choose_match` KREVER re-skåring (`requeue`) – som bare kjøres for `needs_review`-kandidater (ADR 0117).
   Et `warning` ville latt retten publisere, og da ville `choose_match` vært filtrert bort (ikke
   re-inntakbar). `blocker` holder kandidaten til review så handlingen faktisk er tilgjengelig.

## Konsekvenser

- `uncertain_ingredient_match` opprettes nå automatisk, og hele løkken (deteksjon → `choose_match` →
  requeue → re-skåring) virker ende-til-ende. Kanoniserings-confidence er et varig revisjonsspor.
- Terskelen (0,8) er konservativ og navngitt (`UNCERTAIN_MATCH_CONFIDENCE_THRESHOLD`) – kan justeres når
  vi ser den reelle confidence-fordelingen fra kanoniseringen, uten å røre detektorlogikken.
- (Presisert i tillegget til ADR 0117, #713.) Stale artefakt er trygt: etter et `choose_match` + requeue peker linjen på den admin-valgte id-en, som
  ikke matcher den gamle lav-confidence-avgjørelsen, så issuet re-flagges ikke. Eldre kandidater uten
  artefakt gir tomt resultat (ingen deteksjon, ingen feil).
- **Gjenstår:** en nedtrekksmeny i review-UI-et med FORESLÅTTE kandidater krever at kanoniseringen
  emitterer alternativene (ikke bare den valgte matchen); inntil da taster admin id-en (ADR 0117). Den
  dype underoppskrift-aggregeringen (ADR 0114) gjenstår fortsatt.
