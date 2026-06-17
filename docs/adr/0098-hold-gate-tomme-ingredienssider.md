# ADR 0098: Hold-gate for tomme ingredienssider (reviderer ADR 0093/0094 for ernæring)

Status: akseptert
Dato: 2026-06-17

> Reviderer ADR 0093/0094 («publiser med Ikke vurdert») for ÉN dimensjon: ernæring. Bygger på
> fullstendighets-gaten i ADR 0089.

## Kontekst

Den første reelle Wikibooks-importen publiserte oppskrifter der enkelte ingredienser sto med en
HELT TOM side – ingen næringsdata, miljødata eller pris – fordi kanoniseringen lagde
`create_new`-utkast som aldri ble fylt (ofte fordi auto-matchingen bommet, se importloggen). Disse
tomme ingrediensene ble dessuten stilltiende utelatt fra rettens summer.

Repo-eier presiserte regelen (tilbakemelding 2026-06-17): **det er akseptabelt at en oppskrift
publiseres uten _fullstendig skåring_, men IKKE akseptabelt at en _ingrediensside står tom_.** En
oppskrift med en tom ingrediens skal i en admin-kø og holdes tilbake til ingrediensen er fylt –
eller eksplisitt merket «ikke mulig å fylle ut» – før den publiseres.

ADR 0093 hadde gjort manglende dimensjoner ikke-blokkerende (alt vises som «Ikke vurdert»). Det er
fortsatt riktig for **miljø** og **masse** (tynt grunnlag, men ærlig vist). Men for **ernæring** var
det for slapt: en ingrediens uten ett eneste næringstall er en tom side, ikke bare en «tynn» skår.

## Beslutning

Fullstendighets-gaten (`assessIngredientReadiness`, kjørt i `runGatherEvidenceStep`) får et nytt,
deterministisk hold-kriterium ved siden av levedyktighet (ADR 0093):

- **`incompleteIngredients`:** substansielle, ikke-unntatte ingredienslinjer der ingrediensen mangler
  ALL næringsdata (ingen godkjent ernæringsbevis). Dette er en «tom ingrediensside».
- En oppskrift **holdes tilbake** (`canonicalized → blocked_on_ingredients`) når den enten
  1. ikke er levedyktig (ingen delskår mulig – ADR 0093), ELLER
  2. har ≥1 `incompleteIngredient` – SELV om den ellers er levedyktig.

Uendret fra ADR 0093/0094 (publiseres fortsatt, vises som «Ikke vurdert»):
- Manglende **miljø** (tynt eller dokumentert N/A-hull).
- Uløst **masse** (f.eks. `stk` uten standardvekt).

Unntatte linjer (teller ikke): `unspecifiedQuantity` («salt etter behov») og `isGarnish`.
Ernæringsmessig inert **vann** er unntatt fra næringskravet (som før).

`describeHeldBack` skiller de to grunnene i `lastError`: «ufullstendige ingredienser: X mangler
næringsdata (tom ingrediensside)» vs. «for lite kildebelagt data til å beregne noen skår».

## Admin-kø og opphevelse

En tilbakeholdt oppskrift ligger i `blocked_on_ingredients` – en re-inntakbar tilstand (ikke
`needs_review`). Den frigis når de tomme ingrediensene enten:
- **fylles** med næringsdata fra en godkjent kilde (admin-utfylling / `acquire-gaps` / en korrekt
  Matvaretabellen-mapping), eller
- **merkes «ikke mulig å fylle ut»** av admin (bygges i admin-review-køen, fase 3) – da publiseres
  oppskriften med en ærlig opplysning om at ingrediensen ikke har data.

Inntil fase 3 finnes, frigis tilbakeholdte oppskrifter kun ved faktisk datautfylling.

## Konsekvenser

- **Ingen tomme ingredienssider i publiserte oppskrifter.** Tynn skåring er fortsatt OK (ærlig vist);
  en helt udekket ingrediens er det ikke.
- **Deterministisk og offline:** ren kode, samme godkjente kilder som skåringen, reproduserbar.
- **Strengere enn ADR 0093 for ernæring.** Noen oppskrifter som tidligere ble publisert «tynt», holdes
  nå tilbake til den tomme ingrediensen er løst. Det er den ønskede oppførselen (repo-eier-regel).
- **Avgrensning:** «ikke mulig å fylle ut»-utveien og admin-køens nettside bygges i fase 3 (ADR 0066-
  oppfølging, fil-basert). Denne ADR-en innfører kun selve gaten + tilstanden.
