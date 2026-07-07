# ADR 0170: Requeue-drevne review-beslutninger krever en re-inntakbar kandidat (fail-closed)

- Status: Vedtatt
- Dato: 2026-07-07
- Bakgrunn: Codex-review på PR #500. Ser også ADR 0102/0103 (review-issues + resolusjoner),
  ADR 0161 (publiserings-guard, samme «fail closed»-holdning).

## Kontekst

Admin løser et review-problem (`ReviewIssue`) ved å avgi en `ReviewResolution`. Den rene
planleggeren `planReviewResolutions` (`packages/domain`) regner ut hva beslutningen gjør med
oppskriften, og apply-CLI-en `apply-review-issues` (`apps/worker`) skriver den korrigerte
oppskriften tilbake, markerer issuet `resolved`/`dismissed` og re-inntar kandidaten når en
beslutning ber om det.

En rekke handlinger er **requeue-drevne**: de har bare effekt hvis retten kjøres gjennom pipelinen
på nytt (skåring → forklaring → utstyr → review). De setter `requeue = true` og/eller skriver
oppskrift-/bevis-endringer som først blir korrekte ETTER en re-skåring:

- `requeue`, `set_quantity`, `choose_match`, `enter_data`, `borrow_data`, `link_subrecipe`.

Selve re-inntaket i CLI-en er `needs_review → evidence_gathered` og skjer **kun** for kandidater
som står i `needs_review` (`published → evidence_gathered` er forbeholdt oppdateringsagenten, ADR
0052). Men planleggeren er en ren funksjon uten kandidatstatus, så den markerte issuet `resolved`
**uansett** status. For en allerede `published` kandidat ble requeue dermed en no-op mens issuet
likevel ble flippet `open → resolved`.

Netto (bugen Codex fant): hullet forsvant fra admin-køen (`pendingReviewIssues` returnerer kun
`status === "open"`) uten at data faktisk ble lagt inn, og skåren var uendret. Konkret tilfelle:
Gresk salat (`baf03b63-…`, publisert) med feta-velferdshullet `missing_welfare-line1`
(`ing-mvt-feta`) – issuet kunne flippes til `resolved` mens `acquired-welfare-sources.json` fortsatt
var tom og forklaringen fremdeles sa at feta manglet velferdsdata.

## Beslutning

En requeue-drevet beslutning kan **bare** markeres `resolved` dersom kandidaten faktisk kan
re-inntas for re-skåring. Er kandidaten ikke re-inntakbar (f.eks. `published`), **fail-closer** vi:

- **Ren planlegger-logikk:** `planReviewResolutions` får et nytt valg `{ canRequeue?: boolean }`
  (default `true`, så eksisterende kallere og `needs_review`-kandidater er uendret). Når
  `canRequeue` er `false`, hoppes hver requeue-drevet handling over med en tydelig grunn:
  issuet legges **ikke** i `resolvedIssueIds`, `requeue` settes ikke, og ingen oppskrift-/bevis-
  endring skrives. Settet av requeue-drevne handlinger er eksplisitt (`REQUEUE_DRIVEN_ACTIONS` +
  `isRequeueDrivenAction`), slik at CLI og planlegger deler samme definisjon.
- **CLI beregner re-inntakbarheten FØR planleggeren:** `apply-review-issues` slår opp kandidatens
  status (allerede lest av `listCandidates`) og sender `canRequeue = status === "needs_review"`.
  Dermed hoppes requeue-only-beslutninger på ikke-re-inntakbare kandidater over samlet, i stedet
  for å bli angret i etterkant.
- **Ikke-requeue-drevne handlinger er upåvirket:** `dismiss`, `remove`, `edit_steps` og
  `incorporate_subrecipe` krever ikke re-skåring for å ha sin effekt og går som før uansett status.
- **Tydelig rapportering + riktig vei:** CLI-en skriver eksplisitt at beslutningen ble holdt igjen
  fordi retten er publisert/ikke re-inntakbar, at hullet fortsatt vises i admin-køen, og peker på
  riktig spor for en publisert rett: `reassess` (og for dyrevelferd: velferds-kildesporet
  `agent welfare-source` + `reassess`) – ikke requeue.

Dette speiler «fail closed»-holdningen fra ADR 0161: heller stoppe med et tydelig signal enn å
stille skjule at admins beslutning ikke lot seg effektuere.

## Konsekvenser

- Et datahull på en publisert rett kan ikke lenger forsvinne fra admin-køen via en requeue-drevet
  beslutning som i praksis er en no-op. Kortet blir stående til retten faktisk re-inntas
  (oppdateringsagenten) eller hullet tettes gjennom det deterministiske sporet (`reassess`/
  velferds-kildesporet).
- Feta-velferdshullet (`missing_welfare-line1` på `baf03b63`) forblir `open` i fil-køen – slik det
  allerede står i repoet – og skal tettes via kildedyr-sporet (feta er sau-/geitemelksost;
  rubrikker finnes for `sau`/`geit`, se `WelfareSourceAnimal`) + `reassess`, ikke requeue.
- Riktig vei for å faktisk oppdatere en publisert rett er uendret: oppdateringsagentens re-inntak
  (`published → evidence_gathered`) eller `reassess`.
- Web-ens effekt-forhåndsvisning (ADR 0149) bruker fortsatt default `canRequeue: true` (den er
  rådgivende; den autoritative fail-closed-gaten ligger i apply-CLI-en). Å tråkle re-inntakbarhet
  inn i forhåndsvisningen er mulig oppfølging.
