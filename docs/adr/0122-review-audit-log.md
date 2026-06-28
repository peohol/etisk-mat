# ADR 0122: Append-only audit-logg for review-beslutninger (audit/provenans + sporbar angre)

- Status: Akseptert
- Dato: 2026-06-28
- Relaterte: ADR 0102/0103 (generalisert review-modell + apply-lag), ADR 0072 (admin-dashbord),
  ADR 0117/0118/0121 (review-handlinger). Visjonen `docs/architecture/pipeline-admin-vision.md`
  §«Generell review-modell» (audit/provenance, angre). CLAUDE.md-prinsipp 1 (provenance).

## Kontekst

Visjonens «Generell review-modell» krever at admin-beslutninger har **audit/provenans** og **angre**.
Dagens modell (ADR 0102) lagrer ÉN `ReviewResolution`-rad per issue i `review_resolutions`
(upsert på `issue_id`). To hull mot visjonen:

1. **Angre sletter sporløst.** `undoIssueResolution` (og `undoRecipeDecision`) kjører en hard `delete`
   på raden. Etter angre finnes ingen spor av at en beslutning ble tatt, hva den var, eller hvem/når.
   Det bryter ånden i provenance-prinsippet: vi vil kunne svare på «hvem gjorde hva, når og hvorfor»
   for enhver datakorrigering review-laget gjorde.
2. **Overskriving sletter historikk.** En ny resolusjon for samme issue (upsert) erstatter den forrige
   uten å beholde den. Den forrige beslutningen er borte.

`reviewed_by` er i dag valgfri fordi admin ofte er **uautentisert** (admin-allowlist via env, ingen
påkrevd innlogging for selve handlingen). Vi kan derfor ikke garantere en pålitelig bruker-identitet
på hver beslutning – men vi KAN garantere en pålitelig, uforanderlig hendelses-historikk.

## Beslutning

Innfør en **append-only audit-logg** for review-resolusjoner: hver gang en resolusjon avgis/erstattes
ELLER angres, skriver vi en ny, uforanderlig rad i en egen tabell `review_resolution_audit`. Den
nåværende-tilstand-tabellen `review_resolutions` beholdes uendret (én rad per issue, fortsatt fasit for
«hva er den gjeldende beslutningen»); audit-loggen er det fullstendige hendelses-sporet ved siden av.

### Domenemodell (denne slicen)

`packages/domain/src/reviewIssue.ts` får:

- `ReviewAuditEvent = z.enum(["applied", "undone"])` – `applied` når en resolusjon avgis/erstattes,
  `undone` når den angres.
- `ReviewResolutionAuditEntry` – en uforanderlig hendelse: `id` (UUID i produksjon), `issueId`,
  valgfri `candidateId` (for å filtrere historikk per oppskrift), `event`, et **snapshot** av
  resolusjonen hendelsen gjelder (`action` + valgfri `freeText`/`structuredPayload`/`reviewedBy`/
  `notes`), og `recordedAt`. Snapshotet gjør loggen lesbar uten å slå opp den (kanskje slettede)
  `review_resolutions`-raden.
- `buildReviewAuditEntry(snapshot, event, { id, now })` – ren funksjon som bygger en validert
  audit-rad fra en resolusjons-snapshot. Tomme fritekstfelt utelates (samme mønster som
  `buildReviewResolution`).

Append-only håndheves i persistens-/apply-laget (egne slices): audit-repositoryet eksponerer kun
`append`/`list` (ingen update/delete), og DB-tabellen har ingen update/delete-vei i bruk.

### Hvorfor en egen tabell, ikke `status`-felt på `review_resolutions`

Et `status`-felt (f.eks. `active`/`undone`) ville ikke fanget historikk ved overskriving, og ville
blandet «gjeldende tilstand» med «hendelses-spor». En egen append-only tabell holder de to ansvarene
adskilt, gir naturlig kronologi, og lar `review_resolutions` forbli en enkel én-rad-per-issue-fasit.

## Konsekvenser

- Angre blir **sporbar**: en `undone`-rad bevarer hva som ble angret. Sletting av nåværende-tilstand-
  raden er fortsatt riktig (issuet skal bli åpent igjen), men den er ikke lenger sporløs.
- Loggen er additiv og bakoverkompatibel: `review_resolutions`-kontrakten er uendret; eksisterende
  apply-/CLI-flyt påvirkes ikke før audit-skrivingen kobles på.
- `reviewed_by`-usikkerheten er ortogonal: loggen registrerer den best-effort aktøren vi har (eller
  ingen), men garanterer uansett en pålitelig hendelses-historikk.

## Foreslått slice-sekvens (Fase 4)

1. **Denne slicen:** domenemodell (`ReviewResolutionAuditEntry` + `buildReviewAuditEntry`) + tester.
   Ren datakontrakt, ingen migrasjon/persistens.
2. Migrasjon `review_resolution_audit` (append-only; RLS uten policyer som øvrige tabeller) +
   `verify.sql`-sjekk.
3. Repository (`SupabaseReviewResolutionAuditRepository`: kun `append`/`list`) + row-mapping + tester.
4. Web: `resolveIssue`/`undoIssueResolution` skriver en audit-rad ved hver hendelse; data-lag leser
   historikken.
5. Admin-UI: synlig beslutnings-historikk per issue/kandidat (hvem/når/hva) + tydeligere angre-
   bekreftelse.

Senere kandidater i Fase 4 (egne ADR-er ved behov): tilsvarende audit for `recipe_review_decisions`,
egen handlingsflate for `needs_review`-oppskrifter (ADR 0072-gjenstår), og forhåndsvisning av effekten
før lagring.
