# ADR 0112: Fase 3 (del 1) – `edit_steps` i apply-laget

- Status: Akseptert
- Dato: 2026-06-26
- Relaterte: visjonen i `docs/architecture/pipeline-admin-vision.md` (fase 3) og kartleggingen; ADR
  0102/0103 (generalisert review-modell + apply-lag), ADR 0104 (strukturerte steg), ADR 0111 (fase 2-
  deteksjoner). CLAUDE.md-prinsipp 9 (deterministisk effektuering, ingen LLM).

## Kontekst

Apply-laget (`planReviewResolutions`, ADR 0102/0103) effektuerte `set_quantity`, `remove`, `dismiss` og
`requeue`, men ikke `edit_steps`/`enter_data`/`borrow_data`/`incorporate_subrecipe` – de falt til «ikke
effektuert ennå». Visjonens fase 3 ber om at admin skal kunne LØSE (ikke bare kvittere ut) issuene.

`edit_steps` er den naturlige neste effektueringen fordi den – som `set_quantity`/`remove` – kun
RETTER selve oppskriften (ingen ny persistens/evidens, ingen ny kandidat). Den lukker korrigerings-
loopen for `prep_cook_inconsistency` (feilplassert steg) og gir `unused_equipment` et alternativ til å
fjerne utstyret: beskriv bruken i et steg. `enter_data` (kildebelagt evidens + deterministisk
tall-krysssjekk, ADR 0101) og `incorporate_subrecipe` (ny underoppskrift gjennom pipelinen) krever egne
infrastrukturlag og kommer som senere fase-3-deler.

## Beslutning

Effektuer `edit_steps` deterministisk, ende-til-ende:

1. **Apply-engine** (`planReviewResolutions`): admin oppgir en korrigert flat `steps`-liste (påkrevd,
   ≥ 1) og valgfritt en ny `equipment`-liste via `structuredPayload`. Den flate lista blir AUTORITATIV;
   fire-seksjons-feltene (`preparationSteps`/`cookingSteps`) NULLSTILLES og de strukturerte stegene
   (ADR 0104) DROPPES – ellers kunne en stale fase-split/steg-utstyr vises over de nye stegene.
   Pipelinen re-genererer den rike strukturen ved neste kjøring (`requeue`). Ugyldig/tom steps-liste
   hoppes over med en grunn (korrumperer aldri oppskriften), som de øvrige handlingene.
2. **Domene** (`reviewIssue.ts`): `edit_steps` krever `structuredPayload` (superRefine), og
   `resolutionActionsForIssueKind` tilbyr den nå – `prep_cook_inconsistency` → `edit_steps`/dismiss/
   requeue; `unused_equipment` → `edit_steps`/remove/dismiss/requeue – i tråd med regelen «tilby kun det
   apply-laget faktisk effektuerer».
3. **Admin-UI + server action** (`/admin/pipeline/[candidateId]`): et «Rett steg»-felt (ett steg per
   linje) bygger `structuredPayload.steps`; resten av flyten (Supabase-resolusjon → apply-CLI) er
   uendret.

## Konsekvenser

- Admin kan nå rette feilplasserte/uklare fremgangsmåter og «redde» ubrukt utstyr ved å beskrive bruken,
  fullt deterministisk og uten å røre evidens/skår.
- Fire-seksjons-strukturen og de strukturerte stegene gjenoppbygges først ved `requeue`; i mellomtiden
  faller visning/matlaging tilbake til de (korrigerte) flate stegene via `buildGuidedSteps`.
- Tester: apply-engine (erstatt/​nullstill/​drop, utstyr, ugyldig-hoppes-over) + oppdaterte handlings-
  lister (domene + web). Neste fase-3-deler: `enter_data` (writable evidens-lag + ADR 0101-krysssjekk)
  og `incorporate_subrecipe` (underoppskrift som ny kandidat).
