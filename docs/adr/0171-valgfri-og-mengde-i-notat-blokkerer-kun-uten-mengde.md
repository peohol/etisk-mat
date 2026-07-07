# ADR 0171: «Valgfri ingrediens» og «mengde i notat» blokkerer kun når mengden mangler

- Status: Vedtatt
- Dato: 2026-07-07
- Kontekst-arv: ADR 0102 (generalisert review-modell), ADR 0148 (blokker-bevisst overstyring),
  ADR 0054 (uspesifisert mengde), ADR 0160 (vurderingsside med beslutningskort).

## Kontekst

Den deterministiske formdeteksjonen (`detectRecipeShapeReviewIssues`) flagget tre ting som
**blokkere** (røde kort som stopper publisering): `optional_ingredient` (`optional: true`),
`ill_defined_quantity` (`unspecifiedQuantity: true`) og `quantity_in_note` (notatet inneholder et
mengde-/volum-/vekt-token).

Repo-eier (lege + kokk, ikke utvikler) rapporterte at oppskriften «Tzatziki» sto med to røde kort
den mente var feil, også etter nye pipeline-kjøringer – med en opplevd **diskrepans mellom
beslutningene admin hadde tatt og hvor klar flaten mente oppskriften var**:

1. **Dill** (linje: `1 ss`, notat «kan byttes med ¼ ss estragon») fikk `quantity_in_note`. Notatet er
   et **bytteforslag** om en ANNEN ingrediens (estragon); dillens EGEN mengde ligger allerede
   strukturert (`displayQuantity: 1 ss`). Token-regexen fanget «ss» i bytteforslaget. Ekte falsk
   positiv: det finnes ingen mengde å «flytte til de strukturerte feltene» – den er der allerede.
2. **Sitronsaft** (`4 ss`, `optional: true`) fikk `optional_ingredient`. En valgfri ingrediens MED en
   tydelig mengde («Sitronsaft (valgfritt) 4 ss») er et helt normalt, publiserbart oppskriftsledd.

Fordi begge er deterministiske funn på den underliggende oppskriftsfila, GJENOPPSTO de ved hver
kjøring – ingen admin-beslutning kunne fjerne dem. Det er nettopp diskrepansen repo-eier kjente på.

## Beslutning

Det er **mengde-tvetydighet** – ikke `optional`-flagget eller notat-teksten i seg selv – som faktisk
hindrer en pålitelig publisering (masse/skår kan ikke beregnes uten en mengde). Vi lar derfor
alvorlighetsgraden avhenge av om linjen har en **tydelig, strukturert mengde**
(`displayQuantity`/`canonicalQuantity`):

- **`optional_ingredient`**: `blocker` KUN uten en tydelig mengde. MED en tydelig mengde nedgraderes
  den til en ikke-blokkerende **`warning`** (`optional` er rent visning – skåringen teller linjen
  uansett, så en valgfri linje med mengde skårer identisk med en obligatorisk).
- **`quantity_in_note`**: `blocker` KUN når linjen mangler en strukturert mengde (mengden gjemmer seg
  da i notatet i STEDET for i feltene). Har linjen allerede en mengde, er et mengde-token i notatet
  noe annet – typisk et bytteforslag eller serveringshint – og nedgraderes til **`warning`**.
- **`ill_defined_quantity`** er uendret (`blocker` – en helt uspesifisert mengde må defineres).

`warning`-er vises som gule «bør sjekkes»-kort og teller IKKE i publiseringsgatens blocker-liste
(`openBlockerIssues`), så oppskriften blir publiserbar. Informasjonen er fortsatt synlig (ikke skjult),
men stopper ikke en ellers ferdig oppskrift.

## Konsekvenser

- «Tzatziki» (og enhver oppskrift med en kvantifisert valgfri ingrediens eller et bytteforslag-notat
  på en kvantifisert linje) blir publiserbar etter neste pipeline-kjøring – de to kortene blir gule,
  ikke røde, og gaten teller dem ikke. Diskrepansen forsvinner ved roten (falske blokkere som ikke
  kunne ryddes bort av en beslutning).
- **Ingen skåringsendring:** `optional` påvirket aldri skåringen (linjen ble alltid talt med), så
  endringen gjelder kun publiserbarhet/alvorlighetsgrad – ikke tall.
- Kvantifiserte valgfrie ingredienser kan nå publiseres og vises som «(valgfritt)» i katalogen, som er
  et normalt og nyttig oppskriftsmønster.
- **Bevisst ikke gjort:** helt å undertrykke kortene (null kort) for de kvantifiserte tilfellene. En
  gul «bør sjekkes»-warning beholder et lett, ikke-blokkerende spor (f.eks. «sjekk at bytteforslaget
  stemmer») uten friksjon. Kan strammes til «ingen warning» senere om det viser seg unødvendig.
- Deteksjonen er ren og enhetstestet; `optional_ingredient`/`quantity_in_note` har nå eksplisitte
  tester for både blocker- (uten mengde) og warning-utfallet (med mengde).
