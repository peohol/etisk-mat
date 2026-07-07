# ADR 0173: Kun uklar mengde gater review – notater og «valgfri» flagges ikke

- Status: Vedtatt
- Dato: 2026-07-07
- Kontekst-arv: ADR 0102 (generalisert review-modell), ADR 0054 (uspesifisert mengde),
  ADR 0171 (valgfri/mengde-i-notat nedgradert til warning når mengde finnes).

## Kontekst

De formbaserte review-detektorene flagget tre ting på ingredienslinjer: `ill_defined_quantity`
(uspesifisert mengde), `optional_ingredient` (`optional: true`) og `quantity_in_note` (et
mengde-token i fritekstnotatet). ADR 0171 nedgraderte de to siste til `warning` når linjen hadde en
tydelig mengde, men de ga fortsatt gule kort.

Repo-eier presiserte prinsippet: **notater skal ikke spille noen rolle for hvordan en oppskrift
vurderes** – det eneste som betyr noe er den faktiske ingrediensen og den oppgitte mengden. Notater
er ren tilleggsinfo (f.eks. et bytteforslag «kan byttes med ¼ ss estragon»). Målet er **så få røde og
gule kort som mulig**: ting som strengt tatt kan publiseres uten review, skal ikke sendes til review
bare for at admin skal vurdere «valgfritt» eller en notat-tekst.

## Beslutning

`detectRecipeShapeReviewIssues` genererer nå KUN `ill_defined_quantity`. En publiserbar oppskrift
trenger den faktiske ingrediensen + en tydelig mengde – og ingenting annet på linjenivå.

- **`quantity_in_note` genereres ikke lenger.** Notatet er ren tilleggsinfo og skal ikke påvirke
  vurderingen. Gjemmer mengden seg reelt i notatet, mangler linjen uansett en strukturert mengde
  (`unspecifiedQuantity: true` per domeneskjemaet) og fanges da av `ill_defined_quantity`.
  `noteContainsQuantity` + token-regexen er fjernet.
- **`optional_ingredient` genereres ikke lenger.** `optional` er rent visning (skåringen teller
  linjen uansett); en valgfri ingrediens med en tydelig mengde er fullt publiserbar, og en valgfri
  ingrediens UTEN mengde fanges av `ill_defined_quantity` (det er mengden, ikke «valgfri», som er
  problemet).

`optional_ingredient`/`quantity_in_note` beholdes som gyldige `ReviewIssueKind`-verdier (vokabular,
etiketter, `availableResolutionActions`, `set_quantity`-notatrydding) slik at ELDRE, committede
issue-artefakter fortsatt leses/vises/løses – de genereres bare ikke på nytt. Ved neste
pipeline-kjøring forsvinner de fra en oppskrift.

## Konsekvenser

- Langt færre kort: en oppskrift holdes bare tilbake når en mengde faktisk er uklar. Dette
  ferdigstiller Tzatziki-saken (ADR 0171): dill-bytteforslaget og den kvantifiserte valgfrie
  sitronsaften gir nå INGEN kort.
- **Ingen skåringsendring:** `optional` påvirket aldri skåringen; notater påvirket den aldri.
- **Krever en ny pipeline-kjøring** for at eksisterende oppskrifter skal miste de gamle
  optional/quantity_in_note-kortene (issue-artefaktene regenereres av review-steget).
- Enhetstester dekker at kun `ill_defined_quantity` genereres, og at valgfri-med-mengde og
  notat-med-mengde gir tomt resultat. Resolusjons-/CLI-testene konstruerer de to pensjonerte kindene
  direkte (håndteringen for eldre data er fortsatt dekket).
