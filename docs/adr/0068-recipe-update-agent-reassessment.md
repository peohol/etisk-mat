# ADR 0068: Oppdateringsagenten – re-vurdering av publiserte oppskrifter

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, `published → evidence_gathered`), ADR 0061 (skåring), ADR 0065
  (review + publiseringsgate), ADR 0037 (versjonerte oppskriftsformler)

## Kontekst

Statusmaskinen har hele tiden hatt overgangen `published → evidence_gathered` reservert for
«oppdateringsagentens re-inntak ved nye kilder/formelversjoner» (ADR 0052). Den var ikke bygget. Når
en publisert oppskrift er vurdert med en formelversjon som senere bumpes, er den publiserte skåren
utdatert og bør beregnes på nytt med den nye metodikken.

## Beslutning

### 1. Deterministisk trigger: formelversjon

Den alltid-tilgjengelige, deterministiske triggeren er FORMELVERSJON. Hver lagret `Score` bærer sin
`formulaVersion`. Er den eldre enn den gjeldende ratifiserte oppskrifts-formelen for dimensjonen
(`FORMULA_VERSIONS` i `@etisk-mat/scoring`), er vurderingen utdatert. Kun dimensjoner som HAR en
oppskrifts-formel (helse/miljø/dyrevelferd/etikk) vurderes; `price`/`availability` har ingen og regnes
aldri som utdaterte.

Andre triggere – nye kilder eller endret ingrediens-sammensetning (f.eks. etter `apply-reviews`,
ADR 0067) – hører til monitor-/apply-sporet og er bevisst utenfor v1 her. (Den KI-baserte
monitor-agenten, ADR-ene rundt `MonitorReview`, dekker ekstern ny kunnskap.)

### 2. Ren planlegger + tynt CLI-lag

`planReassessment` (ren funksjon) tar kandidatene + deres skårer og returnerer hvilke PUBLISERTE
kandidater som har minst én utdatert skår, med hvilke dimensjoner. `handleReassess` (CLI) leser
fil-køen, planlegger, og re-innta de utdaterte: `published → evidence_gathered` via `advanceCandidate`
(statusmaskinen håndhever overgangen). `--dry-run` viser planen uten å endre status.

### 3. Re-inntak, ikke re-skåring i ett

Agenten flytter bare kandidaten tilbake til `evidence_gathered`; selve re-kjøringen (bevis → skåring →
forklaring → utstyr → review) skjer gjennom de vanlige stegene etterpá. Slik gjenbrukes hele
vurderingshalvdelen uendret, og re-publisering går gjennom den samme publiseringsgaten (ADR 0065) –
ingen snarvei forbi kvalitetskontrollen.

Ved re-inntak SLETTES de nedstrøms KI-svarfilene (`explain/equip/review.response.json`) i `work/<id>/`.
De ble laget mot DE FORRIGE skårene, og siden `submit` godtar en svar-fil når den finnes, ville
re-kjøringen ellers gjenbrukt en gammel forklaring/skeptiker mot et nytt grunnlag i stedet for å kreve
friske svar mot de regenererte promptene (Codex P1, PR #162). De deterministiske stegene
(bevis/skåring) har ingen svar-fil og kjører uansett friskt.

## Konsekvenser

- `pnpm pipeline reassess [--dry-run]` finnes. Med dagens korpus (ingen publiserte oppskrifter ennå –
  lasagnen er `needs_review`) rapporterer den «ingenting å gjøre», men infrastrukturen står klar til
  første publiserte oppskrift og neste formel-bump.
- Re-inntaket lager ingen egen `ProvenanceRun`; de etterfølgende stegene lager sine egne. En egen
  «reassessment»-run-type kan innføres senere hvis vi vil spore selve re-inntaket eksplisitt.
- Naturlig utvidelse: trigger også på endret ingrediens-sammensetning (koble `apply-reviews` til en
  re-inntaks-markør) og på ny kildeevidens (monitor-agenten), samt en orkestrator som kjører hele
  re-kjøringen automatisk i stedet for manuelle submit-steg.
