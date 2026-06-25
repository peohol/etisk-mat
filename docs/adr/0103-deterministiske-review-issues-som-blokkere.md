# ADR 0103: Deterministiske review-issues som publiseringsblokkere

Status: akseptert
Dato: 2026-06-25

> Bygger på ADR 0102 (generalisert review-modell). Strammer publiseringskravene i tråd med
> repo-eiers robusthetsvisjon: ingen publisert oppskrift skal ha uklare mengder, valgfrie
> ingredienser eller mengde gjemt i fritekstnotat. Presiserer/strammer ADR 0054 (se «Forhold til
> tidligere ADR-er»).

## Kontekst

Repo-eier observerte at publiserte oppskrifter kan inneholde ingredienser uten klart definert
mengde, `optional: true`-ingredienser, og mengde/volum/vekt gjemt i grå fritekstnotater (som heller
ikke skalerer ved porsjonsendring). Visjonen er at **alle ingredienser i alle publiserte oppskrifter
skal ha klart definert mengde**, slik at minst mulig skjønn overlates til brukeren, og at slike
problemer i stedet rutes til admin-review der admin tildeler en tydelig mengde.

ADR 0102 innførte den generaliserte review-modellen (`ReviewIssue` + `ReviewResolution`). Denne
ADR-en kobler de første DETERMINISTISKE issue-sjekkene inn i pipelinen og gjør dem til
publiseringsblokkere.

## Beslutning

I review-steget (`runReviewStep`, `equipped → reviewed → {published|needs_review}`):

1. **Deteksjon (ren funksjon, ADR 0102):** `detectRecipeShapeReviewIssues` finner de formbaserte
   problemene på ingredienslinjene:
   - `optional_ingredient` – `optional: true`
   - `ill_defined_quantity` – `unspecifiedQuantity: true`
   - `quantity_in_note` – notatet bærer mengde/volum/vekt (token-basert, diakritikk-foldet)

   Alle er `severity: "blocker"`.

2. **Persistens (pipeline-OUTPUT):** issuene lagres som fil-artefakt `data/pipeline/issues/<id>.json`
   via den nye `ReviewIssueStorePort` (fil-store; «filer som innboks/arbeidsbenk»). Admin-flaten leser
   dem read-only (Fase 3).

3. **Gating (én kilde til sannhet):** publiseringsgaten (`evaluatePublication`) fikk en ny inngang
   `deterministicBlockers: string[]`. Blocker-issuenes korte etiketter (`reviewIssueGateLabel`, f.eks.
   «Valgfri ingrediens (linje 2)») mates inn der. Finnes minst én blocker, settes `status: hold` og
   kandidaten går til `needs_review` (forkastes ALDRI automatisk – en blocker betyr «må rettes», ikke
   «ugyldig rett», jf. ADR 0065).

De data-avhengige sjekkene (manglende miljø/velferd/pris, ubrukt beholder, sammensatt ingrediens)
føyes til samme mekanisme i senere byggesteg – de trenger evidens-/steg-data og kjøres i
pipeline-laget.

## Forhold til tidligere ADR-er

- **ADR 0054** tillot bevisst `unspecifiedQuantity` (f.eks. «salt etter smak», lasagneplater) som en
  GYLDIG strukturert tilstand. Denne ADR-en strammer det for PUBLISERING: en uspesifisert mengde er nå
  en publiseringsblokker som ruter til admin-review, der admin tildeler en tydelig mengde (eller
  bekrefter at den forblir uspesifisert via en `ReviewResolution` – en bevisst, sporbar overstyring,
  ikke en stille publisering). `unspecifiedQuantity` er fortsatt et gyldig DATAFELT; det er bare ikke
  lenger nok til å auto-publisere.
- **ADR 0093/0094** (publiser med «Ikke vurdert») gjelder TYNT DATAGRUNNLAG (lav confidence,
  manglende dimensjoner) – det er fortsatt lov. Denne ADR-en gjelder FORMFEIL i selve oppskriften
  (uklar mengde/valgfri/mengde-i-note), som er noe annet og fortsatt blokkerer.

## Migrasjonssikkerhet

Eksisterende publiserte oppskrifter **av-publiseres ikke retroaktivt** – gaten kjører kun på
kandidater som går gjennom review. Når en publisert oppskrift re-inntas (oppdateringsagenten,
`reassess`, ADR 0068) vil den nye, strammere gaten kunne holde den til review hvis den har slike
formfeil. Det er den ØNSKEDE oppstrammingen; admin rydder via review-flaten (Fase 3). Seed-validering
(`apps/web/src/data/*.test.ts`) er ren skjemavalidering og berøres ikke.

## Alternativer vurdert

- **`unspecifiedQuantity` som `warning` (ikke blocker).** Forkastet for nå: visjonen er eksplisitt på
  at «1 klype salt» og «masse basilikum» skal til review. Kan mykes opp senere ved å nedgradere den
  ene `kind`-en til `warning` uten å røre mekanismen.
- **Egen pipeline-status for formfeil.** Unødvendig: `needs_review` + persisterte issues dekker det,
  og holder statusmaskinen enkel.

## Konsekvenser

- Nye/re-inntatte kandidater med valgfri ingrediens, uspesifisert mengde eller mengde-i-note holdes
  til `needs_review` med konkrete, persisterte issues.
- Grunnlaget for Fase 3 (handlingsbar admin-review) og apply-CLI-et er på plass: issues finnes som
  fil-artefakter, gaten reflekterer dem, og `ReviewResolution` (Supabase, ADR 0102) er klar til å bære
  admins rettelser.
- Ingen endring i statusmaskinen, skåringsformlene eller eksisterende migrasjoner.
