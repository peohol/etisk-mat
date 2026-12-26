# ADR 0166 – Admin kan endre visningsnavn og kategori på ingredienser (redigerbart overlegg)

- **Status:** vedtatt
- **Dato:** 2026-07-05
- **Beslutningstaker:** Claude (autonomt, etter repo-eier-bestilling: «Gjør det mulig for admin å endre
  visningsnavn og kategori på ingredienser.»)

> **Oppdatert av ADR 20261226-ggqg:** kategorien gjelder nå også i skåringen og fil-pipelinen, og kjøtt, fisk, egg og
> meieri kan ikke rettes til en annen kategori.

## Kontekst

Ingrediensene på plattformen stammer fra to steder: Matvaretabellen-korpuset (innebygd i koden,
`@etisk-mat/matvaretabellen`) og pipeline-utkast/databasen. Navnene fra korpuset er ofte tekniske
(«Melk, lettmelk 1,0 %»), og en ingrediens kan ha havnet i feil grovkategori. En ikke-teknisk
innholdsredaktør (CLAUDE.md sitt admin-UX-prinsipp) trenger å kunne rette dette uten kode, ny deploy
eller kjennskap til korpuset – direkte der ingrediensen vises.

Korpuset er read-only i drift (kode-seed, Vercels filsystem er read-only i runtime), så navnet/kategorien
kan ikke redigeres «i kilden». Vi har allerede et etablert mønster for nettopp dette: redigerbare
OVERLEGG i databasen som legges oppå seed-dataen per forespørsel («DB vinner, seed som fallback»),
brukt for datalån (ADR 0130/0131) og kildedyr (ADR 0136), og admin redigerer dem direkte på
innholdssiden (ADR 0152).

## Beslutning

Innfør et redigerbart **visningsoverlegg** for ingrediensers navn og kategori, etter nøyaktig samme
mønster som datalån/kildedyr.

### Domenemodell

- `IngredientDisplayOverride` i `@etisk-mat/domain`: `{ ingredientId, displayName?, category? }`, med et
  refinement om at minst ett av `displayName`/`category` må være satt (et tomt overlegg er meningsløst).
  `category` er bundet til `IngredientCategory`-vokabularet.
- Ren, idempotent hjelper `applyIngredientDisplayOverride(ingredient, override)` som setter nytt
  navn/kategori når overlegget har dem. Den **rører aldri `slug`** (URL-nøkkelen holdes stabil, så
  lenker/oppslag og «Brukes i» ikke brekker) og ingen deterministiske tall (næring/pris/miljø) –
  overlegget er rent presentasjon (prinsipp 9).

### Lagring

- Tabellen **`ingredient_display_overrides`** (migrasjon `20260705120000`): `ingredient_id` som
  primærnøkkel (ÉT overlegg per ingrediens), `display_name`/`category` nullable. Nøkles på
  **fixture-/utkast-id** (f.eks. `ing-mvt-melk`) – `text`, bevisst INGEN hard FK, samme som de øvrige
  overleggstabellene. CHECK-er håndhever «minst ett felt satt», ikke-tomt navn, og at `category` er i
  IngredientCategory-vokabularet (hold i synk med domeneskjemaet). RLS på uten policyer (server-only via
  service_role); atomiske RPC-er `upsert_ingredient_display_override`/`delete_ingredient_display_override`.
- Repository `SupabaseIngredientDisplayOverrideRepository` etter standardmønsteret (validerer mot Zod
  FØR skriving).

### Anvendelse (web)

- Et request-cachet web-lag (`loadActiveDisplayOverrides`, `react`-cache) leser overleggene ÉN gang per
  forespørsel som et `Map<ingredientId, override>`.
- Katalogen (`loadPublishedIngredients`/`loadPublishedIngredientBySlug`) legger overleggene oppå den
  (datalån-)cachede basen og **re-sorterer** (kategori → navn), så ingrediensoversikten forblir korrekt
  gruppert også når et overlegg flyttet en ingrediens til en annen kategori. Detaljsiden anvender
  overlegget på den valgte ingrediensen (også for DB-egne/live rader).

### Admin-UX

- En ny modul «Visningsnavn og kategori» rett under overskriften på ingredienssiden (kun admin, ADR 0152):
  tekstfelt for navn + nedtrekk for kategori (dagligdagse etiketter), «Lagre», og «Tilbakestill til
  original» når et overlegg finnes. Ett klikk; systemet ordner resten. Endringen slår ut med en gang på
  ingredienssiden og i oversikten (`router.refresh()` + `revalidatePath`).

## Konsekvenser

- Admin kan rette navn/kategori uten kode eller deploy; endringen er sporbar (én rad, egne timestamps)
  og reversibel (slett overlegget → tilbake til seed).
- **Kjent avgrensning:** søket (`/sok`), «Hva kan jeg lage» og handlelisten bruker fortsatt den STATISKE
  seed-katalogen (synkron modul-konstant, kan ikke lese DB ved import), så et overlegg vises ennå ikke
  der. Det er konsistent med hvordan datalån-overlegget også kun slår ut på de per-forespørsel-stiene, og
  kan gjøres request-basert i en senere slice om behovet melder seg.
- Worker/fil-pipelinen wirer ikke overleggs-tabellen (samme som datalån/kildedyr i dag), så CLI-skåring
  bruker foreløpig seed-navnet/-kategorien. Overlegget påvirker uansett ikke skår utover kategori på
  web-detaljsiden.
- Migrasjonen må kjøres mot DEV (GitHub Actions `migrate-supabase-development.yml`) før endringen virker
  deployert.
