# ADR 0095: Admin-utfylling for tilbakeholdte oppskrifter (CLI)

Status: akseptert
Dato: 2026-06-16

> Trinn 3 av «Publiser med Ikke vurdert» (ADR 0093/0094). Trinn 1–2 sørget for at levedyktige retter
> publiseres med «Ikke vurdert»; de aller tynneste holdes tilbake (`blocked_on_ingredients`). Denne
> ADR-en gir admin en måte å FYLLE INN manglende data på de tilbakeholdte rettene, så de ikke bare
> blir liggende parkert.

## Kontekst

Repo-eier valgte (2026-06-16) **CLI/fil-håndtrykk nå, web-admin-side senere** (auth er utenfor v1).
En tilbakeholdt kandidat har en presis arbeidsliste i `lastError` (fra `assessIngredientReadiness`):
hvilke substansielle ingredienser som mangler hvilke kjernedimensjoner (masse/ernæring/miljø).

De vanligste hullene:
- **masse**: en `stk`-linje uten standardvekt, eller en linje uten kanonisk mengde. Etter ADR 0092
  løses de fleste `stk`-vekter automatisk fra Matvaretabellen; det som gjenstår er varer uten egnet
  porsjonsdata.
- **miljø**: ingrediensen er ikke mappet til et Poore & Nemecek-produkt (auto-innhentingen fant
  ingen trygg kategori).
- **ernæring**: ingen Matvaretabellen-treff (sjelden – krever ny mapping/kuratering).

## Beslutning

Ny CLI `pnpm pipeline fill-in` (fil-håndtrykk, samme mønster som `reassess`/`acquire-gaps`):

- **`pnpm pipeline fill-in --list`** – lister alle tilbakeholdte kandidater (`blocked_on_ingredients`)
  med arbeidslista. Read-only oversikt.
- **`pnpm pipeline fill-in --candidate <id>`** – skriver en utfyllingsmal
  (`work/<id>/fill-in.json`) som lister hver hull-ingrediens og feltene admin kan fylle. Admin
  redigerer fila.
- **`pnpm pipeline fill-in --candidate <id> --apply`** – leser den utfylte mala, bruker verdiene, og
  RE-INNTAR kandidaten `blocked_on_ingredients → canonicalized`. Deretter kjører admin
  `submit --step evidence` (eller `run`) på nytt – levedyktighets-gaten sjekker da på nytt.

### Hva som kan fylles

**Masse** (del 1/2) – per hull-linje som mangler masse, i mala:
- `canonicalQuantity` (tall) + `canonicalUnit` (`g`/`ml`) – den kanoniske mengden for DENNE
  oppskriftslinja (f.eks. «1 stk avokado ≈ 200 g» → `canonicalQuantity: 200, canonicalUnit: "g"`).
- Vi setter dette på OPPSKRIFTSLINJA (i `work/<id>/recipe.json`), ikke `gramPerPiece` på ingrediensen.
  Grunn: `ingredients.getById` returnerer Matvaretabellen-importen FØR et utkast, så et
  `gramPerPiece`-overstyr ville blitt ignorert for `ing-mvt-*`. Linje-mengden er universelt effektiv
  (gaten sjekker `line.canonicalQuantity` først) og rører ikke delte fixturer.

**Miljø** (del 2/2, repo-eier-valg 2026-06-16: «skriv til delt impact-fixtur som auto») – per hull-linje
som mangler miljø:
- `pooreNemecekProduct` (navn) – admin velger ETT P&N-produkt fra `pooreNemecekProductOptions`
  (følger med i mala). Vi kaller `runEnvironmentAcquire` med eksplisitt `product`, som skriver den
  DELTE `@etisk-mat/impact`-fixturen (`acquired-environment-selection.json`) – nøyaktig samme mekanisme
  som auto-innhentingen, bare menneskevalgt. Ukjent produkt eller en allerede mappet ingrediens hoppes
  trygt over (kaster ikke). Mappingen gjelder ingrediensen overalt; commit fixtur-endringen.

`rationale` (tekst) er **påkrevd** når en verdi (masse eller miljø) fylles. For masse legges den på
linjas `note`; for miljø går den inn i P&N-seleksjonens `rationale`. «Ingen verdi uten kilde»: P&N-
produktet er kilden (globalt snitt), masse-mengden er manuell kuratering med begrunnelse. Oppskriften
forblir `needs_review`/utkast til den ev. publiseres.

### Utenfor dette trinnet

- **`gramPerPiece` på ingrediensnivå** (sett én gang for en egendefinert ingrediens brukt i flere
  oppskrifter) – krever håndtering av import-vs-utkast-presedensen; tas ved behov.
- **Ernæring** fylles ikke her – det krever en Matvaretabellen-mapping (acquire-gaps/kuratering).
  Hull av denne typen rapporteres i mala, men kan ikke fylles direkte.

Determinismen, statusmaskinen (`blocked_on_ingredients → canonicalized`) og provenansen er som ellers
i pipelinen; CLI-en orkestrerer bare utfyllingen og re-inntaket.

## Konsekvenser

- Tilbakeholdte oppskrifter er ikke en blindvei: admin ser nøyaktig hva som mangler (`--list`), fyller
  inn (`--candidate`/`--apply`), og kjører dem videre.
- Admin-utfylte masseverdier er kildebelagte (`manual_entry` + rationale), ikke udokumenterte gjetninger.
- Mekanismen er fil-basert (ingen auth), klar for en senere web-admin-side når auth innføres.
