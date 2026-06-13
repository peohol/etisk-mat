# ADR 0060: Masse­oppløsning fra Matvaretabellens porsjonsdata

- Status: Akseptert
- Dato: 2026-06-13
- Relatert: ADR 0006 (enheter/`stk`), ADR 0057/0058 (bevis + korpus), masselaget i
  `packages/scoring/src/mass.ts`, `docs/adr/0029` (valgfri kanonisk masse)

## Kontekst

Skåringssteget (neste) trenger ingrediensmasser i gram for å regne masse-vektede oppskriftsskår.
De fleste oppskriftslinjer oppgir mengde i `stk`, `ss`, `ts`, `ml`, `dl` – ikke gram – så masselaget
trenger tetthet (`densityGramPerMl`) og standardvekt per stykk (`gramPerPiece`) på ingrediensene.
Repo-eier valgte: «bruk en standard porsjonstabell hvis det finnes».

Den finnes – i selve Matvaretabellen: hver matvare har `portions` (husholdningsmål, f.eks.
«1 dl = 55 g», «1 stk = 160 g»). 1815 av 2121 matvarer har dem. Det er samme godkjente kilde
(KUN nutrition utvides ikke – dette er fysiske mål), samme lisens (mellomlagring tillatt).

## Beslutning

### 1. Porsjonsdata lagres i snapshoten, UTENFOR nærings-hashen

`SnapshotRow` får et valgfritt `portions`-felt (rå husholdningsmål fra API-et). Det ligger bevisst
utenfor `raw`/`snapshotHash`: porsjoner brukes til masse, ikke til næringsverdier, så de eksisterende
nærings-hashene (og dermed bevis-provenance) er BEVART byte-identisk. 20 av de 22 korpusmatvarene
har porsjonsdata (miso og plantebasert middagsdeig mangler den i API-et).

### 2. Deterministisk, entydig utledning

`mapFood` setter på `Ingredient`:
- **`densityGramPerMl`** fra «dl»-porsjonen (entydig: 1 dl = 100 ml ⇒ tetthet = gram/100). Lar
  masselaget regne `ml`/`dl`/`ss`/`ts` → gram.
- **`gramPerPiece`** KUN fra en porsjon med `portionName === "stk"` (ekte tellbart stykk) når det
  finnes nøyaktig én. VIKTIG (Codex-review): `portionUnit === "stk"` er IKKE nok – Matvaretabellen
  bruker den enheten også for «spiseskje», «teskje», «glass», «porsjon» og «fedd». Uten
  `portionName`-filteret ville salt/pepper/olje/mel/melk fått en skje-/glassvekt som «gram per
  stykk». Filteret hindrer det; matvarer uten en ekte stk-porsjon forblir uoppløste for `stk`-linjer.

Begge er kildebelagte, og **emit som faktatall**: hver utledet verdi får et eget (beskrivende)
`EvidenceItem` + en `AttributeProvenance` (`attribute: "densityGramPerMl"`/`"gramPerPiece"`), slik
at masse-dekningsgaten (`assessMassProvenanceCoverage`) ser dem som kildebelagte ved skåring/
publisering. Masse-beviset holdes utenfor ingrediensens nærings-`evidenceIds` (de forblir de ni
næringstallene), men inngår 1:1 i importens samlede bevis/attributter.

### 3. Kjent begrensning: `stk` som betyr noe annet enn «hel vare»

For hvitløk er den ekte «stk»-porsjonen den HELE løken (45 g), mens oppskrifter typisk teller
`fedd` (~3 g). `gramPerPiece` blir derfor den hele løken, og en «2 stk»-linje som egentlig betyr
«2 fedd» overestimeres. Dette er et oppskriftslinje-/enhetsproblem (linjen bærer i dag bare
`note: "fedd"`), ikke et ingrediensproblem, og løses senere på enhetsnivå (se TODO). Effekten på
en oppskriftsskår er liten (hvitløk er et marginalt massebidrag) og skåren er uansett «grovt
estimert».

## Konsekvenser

- Masselaget kan nå regne ut gram for de fleste volum- og mange stykk-baserte oppskriftslinjer i
  korpuset, som er forutsetningen for masse-vektet skåring (neste steg).
- Tvetydige `stk` (hvitløk fedd) og uspesifiserte mengder (basilikum, olivenolje, lasagneplater)
  forblir uoppløste her; de håndteres i skåringssteget med sjablong/«grovt estimert»-merking
  (`formatNutritionValue` + disclaimer, ADR 0059) – aldri som presise tall.
- Web-appens faktagrunnlag får samtidig tetthet/stykkvekt for ingrediensene (nyttig for fremtidig
  porsjonsskalering), uten endring i næringsverdiene.

## Alternativer vurdert

- **Hånd-kuratert porsjonstabell (Helsedirektoratet e.l.):** unødvendig – Matvaretabellen, som
  allerede er den godkjente næringskilden, har porsjonsdata for de samme matvarene.
- **Gjette gramPerPiece ved flere stk-porsjoner (f.eks. største):** ville gitt feil masse for
  hvitløk (hel vs fedd). Forkastet til fordel for «kun ved entydig stk».
- **Legge portions i `raw` (i hashen):** ville endret alle nærings-hashene og brutt bevis-
  provenance. Holdt utenfor.
