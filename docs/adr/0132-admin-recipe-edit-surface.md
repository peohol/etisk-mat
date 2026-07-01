# ADR 0132: Admin-redigeringsflate for publiserte oppskrifter (to spor + deterministisk klassifikator)

- Status: Akseptert (repo-eier-beslutning 2026-06-29)
- Dato: 2026-06-29
- Relatert: ADR 0102/0103 (review-modell), ADR 0113 (enter_data apply-motor), ADR 0119 (enhetsveksling),
  ADR 0124 (substitusjoner: «DB vinner»-overlegg), ADR 0131 (redigerbare datalån), ADR 0052/0053
  (agentpipeline + Routines), `docs/architecture/pipeline-admin-vision.md` (Fase 4)

## Kontekst

Fase 4 i veikartet krever en egen flate der admin kan REDIGERE en publisert oppskrift: slette/legge til
ingredienser, endre mengder, endre standard visningsenhet, slette/legge til utstyr, og redigere
stegtekst. Repo-eier har presisert et viktig skille: admin skal **aldri** kunne overstyre hvordan en
oppskrift skåres – kun endre de underliggende dataene (ingredienser/fremgangsmåte). Skårene skal alltid
beregnes på nytt av de versjonerte formlene (CLAUDE.md prinsipp 4/8/9).

Endringene er ikke like: noen kan utføres umiddelbart og deterministisk, mens andre trenger
agent-gjennomgang (dataimport eller språkvask). Repo-eiers ønske: flaten analyserer redigeringen
fortløpende og forteller admin hvilket spor den havner i, med tilsvarende bekreft-knapp.

To arkitektoniske rammer gjelder (vision §«Arkitekturprinsipper»): (1) Vercel-runtime kan ikke skrive
til filsystemet, så «umiddelbare» endringer kan ikke skrive om den innbakte oppskriftsbunten – de må gå
via et Supabase-overlegg som visningen union-er inn per forespørsel; (2) ingen publiserte faktatall uten
kilde, og modell-/agentarbeid valideres deterministisk før persistens.

## Beslutning

**To spor, drevet av én ren klassifikator.**

- **⚡ Umiddelbart (deterministisk):** mengde-/enhetsendringer, sletting av en ingrediens, og tillegg av
  en ingrediens som ALLEREDE finnes i korpuset/DB-en. Disse trenger ingen agent: næring/skår beregnes på
  nytt med eksisterende formler, og resultatet lagres i et nytt **Supabase-overstyringslag** («DB
  vinner», på linje med substitusjoner ADR 0124 og datalån ADR 0131) som oppskriftsvisningen union-er
  inn per forespørsel. Da slår endringen ut i appen uten ny deploy. Mengde/enhet kommer fra STRUKTURERTE
  inputfelter (ikke fritekst), så det er ingen LLM-tallavlesning å krysssjekke (ADR 0101 gjelder ikke).

- **🤖 Agent:** tillegg av en ingrediens som IKKE finnes (krever kildebelagt dataimport, `acquire-gaps`
  → kanonisering → bevis), utstyrsendringer, og endring av stegtekst (språkvask + re-generering av
  strukturerte steg). Disse sendes som en re-køet kandidat gjennom pipelinen (ADR 0052/0053) – «foretrekk
  ny kandidat ved store semantiske endringer» (vision).

**`classifyRecipeEdit(changes, ctx)` (denne slicen)** er en ren, testbar funksjon i `@etisk-mat/domain`
som klassifiserer hver endring og returnerer `mode: "immediate" | "agent"`. Hele redigeringen er
`immediate` kun hvis INGEN enkelt-endring lander i agent-sporet. Konteksten injiseres som rene predikater
(`isKnownIngredient`, `isUnitUsable`, `lineIngredientId`, `isLineUsedInStep`), så domenelaget er fritt for
I/O; senere slices wirer på ekte korpus-/enhetsoppslag. Samme funksjon driver både feedback-teksten
(«Endringene kan utføres umiddelbart.» / «Endringene krever agentgjennomgang.») og bekreft-knappen
(«Oppdater oppskriften nå» / «Overlat til agentene nå»), så UI og effekt aldri spriker.

### Kanttilfeller

- Enhetsbytte til noe vi ikke kan regne om (f.eks. `ml` uten tetthet) → agent-sporet
  (`unit_needs_conversion_data`): ingrediensen må hentes/oppdateres.
- Sletting av en ingrediens et tilberedningssteg refererer til → agent-sporet
  (`removed_ingredient_used_in_step`): stegene må ryddes.
- `stk` uten standardvekt regnes som «brukbar» (gir et dekningshull, ikke en blokker, ADR 0029).

## Konsekvenser

- Admin kan korrigere oppskrifter uten å vente på en full pipeline-runde for de deterministiske
  endringene, og uten noen gang å kunne overstyre skår.
- Et nytt Supabase-overstyringslag kommer (egen slice), med samme «DB vinner, bunt som fallback»-mønster
  som allerede er etablert – ingen ny arkitekturkategori.
- Klassifikatoren er ren og fullt testbar; resten av flaten bygges i avgrensede slices.

## Slices

1. **(denne)** Domenemodell (`RecipeEditChange`/`RecipeEdit`) + ren `classifyRecipeEdit` + feedback-helper
   + tester. Ingen persistens/UI/pipeline.
2. DB-migrasjon `recipe_overrides` + RPC + repository (speiler ADR 0124/0131).
3. Web-lesesti: union overlegg inn i `pipelineRecipeView` (recompute), «DB vinner».
4. Admin-redigeringsflate (UI) med live-klassifisering + to-modus bekreft + server-actions.
   - 4a (gjort): mengde/enhet + linjefjerning (umiddelbart).
   - 4b (gjort): legg til KJENT ingrediens (umiddelbart), utstyr og stegtekst i editoren.
5. **(gjort)** Agent-sporet: edit-som-krever-agent → `recipe_submissions`/requeue med redigerings-kontekst.
   En redigering som krever agent (ny fritekst-ingrediens, endret utstyr/stegtekst, eller fjerning av en
   steg-brukt ingrediens) rendres til rå tekst (HELE gjeldende oppskrift + «endringer admin ber om») og
   legges i admin-innboksen (`recipe_submissions`), som `intake-submissions` (ADR 0116) broer inn i
   pipelinen – ingen ny tabell. Ny domene-endringstype `add_new_ingredient` (fritekst-navn) lar admin legge
   til en ingrediens som ikke finnes i korpuset ennå. Kjent begrensning: pipelinen produserer en NY kandidat
   (dedup lenker den); å oppdatere den publiserte oppskriften på plass er dypere pipeline-arbeid.
6. **(gjort)** Audit + angre (ADR 0122-mønsteret). Append-only `recipe_override_audit` (snapshot av
   ingredienslista + FORRIGE liste per hendelse) ved siden av `recipe_overrides` (fasit). Domene
   (`RecipeOverrideAuditEntry` + `buildRecipeOverrideAuditEntry` + ren `planOverrideUndo`), repository,
   web-wiring (skriver `applied` ved hver umiddelbar redigering, `undoRecipeOverride`-action gjenoppretter
   forrige liste / sletter overlegget), og «Endringshistorikk» + «Angre siste endring» i editoren. Gjelder
   KUN det umiddelbare sporet; agent-innsendinger spores i pipeline-innboksen.

## Bevisst utsatt

Selve overstyrings-persistensen, recompute-wiringen, UI-et og agent-køingen (slices 2–6). Klassifikatorens
predikat-implementasjoner (ekte korpus-/enhetsoppslag) wires i slice 3/4.
