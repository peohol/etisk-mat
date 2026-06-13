# ADR 0057: Fagagent-/bevisinnsamlingssteget – deterministisk ernæring + ærlige hull

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0052 (pipelinen, steg 9 + steg 10-prinsippet), ADR 0056 (kanonisering),
  ADR 0013/0023 (Matvaretabellen-bevis), `packages/domain/src/gatheredEvidence.ts`

## Kontekst

Etter kanonisering (ADR 0056) står oppskriftskandidaten i `canonicalized` med ingredienser som
enten peker på en kanonisk ingrediens (f.eks. Matvaretabellens `ing-mvt-gulrot`) eller er nye
utkast. Neste steg i statusmaskinen er bevisinnsamling (`canonicalized → evidence_gathered`):
knytte kildebelagte fakta til hver ingrediens, slik at skåringen senere har noe å regne på.

Repo-eier ønsker at dette skal skje **automatisk** når nye ingredienser dukker opp – systemet skal
etter hvert «leve sitt eget liv» uten manuell input.

## Beslutning

### 1. Strukturert kilde ⇒ deterministisk belegging (ikke KI)

For ernæring (dimensjon `health`) er kilden Matvaretabellen, som er en **strukturert** tabell.
ADR 0052 steg 10 slo fast at deterministisk kode gir en *sterkere garanti* enn en KI-agent når
oppgaven kan løses uten skjønn. Det gjelder her: å slå opp næringsverdier i en tabell skal ikke en
språkmodell gjøre – det er en oppskrift for hallusinasjon. Derfor er ernærings-beleggingen
**deterministisk**: `runGatherEvidenceStep` slår hver ingrediens opp mot godkjent ernæringsbevis
(`EvidenceStorePort.nutritionFor`, som i v1 leser Matvaretabellen-importens `EvidenceItem`-er) og
bygger en dekningsrapport. Ingen modellkjøring, ingen svar-fil – steget kjøres rett av CLI-en
(`pnpm pipeline submit --step evidence`), som forfilteret.

Den KI-baserte fagagenten (`gatherEvidence`, `evidence-gathering@0.3.0`) er fortsatt riktig verktøy
for **ustrukturerte** kilder – en miljø- eller dyrevelferdsrapport som faktisk må *leses* – og
aktiveres når slike kildeutdrag finnes. I dag har vi bare den strukturerte Matvaretabellen-kilden,
så steget er rent deterministisk.

### 2. Ingen påstand uten kilde – hull gjøres eksplisitte

Resultatet er en `RecipeEvidenceGatheringResult`: én rad per distinkt ingrediens med `covered`
(true/false), `evidenceIds` og kilde. Ingredienser uten godkjent ernæringskilde får **tom
evidens** og rapporteres som hull – aldri en oppdiktet verdi. Dette er det ikke-forhandlelige
prinsippet (provenance) håndhevet i datamodellen: `covered=true` krever minst ett `evidenceId`.

Steget **avanserer** kandidaten til `evidence_gathered` også med delvis dekning. Hull er en
gyldig, dokumentert tilstand; skårings- og publiseringsstegene håndterer konsekvensen (en
ingrediens uten ernæringsdata kan ikke gi en publiserbar helseskår). Dekningsrapporten committes
til `data/pipeline/evidence/<kandidat>.json`, så review ser nøyaktig hva som mangler kilde.

### 3. Provenance

Et deterministisk `ProvenanceRun` (`runType: source_import`, `createdBy: system`, ingen
`promptVersion`) med inn-/ut-hash og `evidenceIds`/`sourceIds` gjør kjøringen reproduserbar og
sporbar. Ingen ny run-type ⇒ ingen migrasjon.

## Konsekvenser

- Lasagne-kandidaten: gulrot (→ `ing-mvt-gulrot`) dekkes deterministisk av Matvaretabellen; de
  18 nye utkast-ingrediensene (løk, hvitløk, melk, …) rapporteres som hull. Dekningsrapporten
  gjør **datagapet** konkret og committet.
- Den autonome mekanismen er på plass: i det øyeblikk en ingrediens får ernæringsbevis fra en
  godkjent kilde, plukker steget det opp automatisk – uten kodeendring. Det som gjenstår for at
  systemet skal «leve sitt eget liv», er å **åpne datakranen**: utvide den godkjente
  ernæringskilden (Matvaretabellen) til å dekke flere matvarer. Det er en bevisst repo-eier-
  beslutning (ekstern tjeneste / kontrollert henting, jf. CLAUDE.md og kildepolicyen), ikke noe
  pipelinen gjør på egen hånd.
- Miljø- og dyrevelferds-dimensjonene venter på kildedata (snapshots/utdrag fra Poore-Nemecek,
  Veterinærinstituttet m.fl.); da aktiveres KI-fagagent-grenen for de ustrukturerte kildene.

## Alternativer vurdert

- **La KI-agenten hente ernæringstall fra «egen kunnskap»:** brudd på provenance-prinsippet og en
  hallusinasjonsrisiko. Forkastet.
- **Blokkere (needs_review) ved manglende dekning:** ville stoppet hver oppskrift med minst én
  udekket ingrediens på ubestemt tid. Hull er en normaltilstand i en database under oppbygging;
  vi dokumenterer dem i stedet, og lar de senere gatene avgjøre publiserbarhet.
