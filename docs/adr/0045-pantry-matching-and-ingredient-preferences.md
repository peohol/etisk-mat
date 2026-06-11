# ADR 0045: «Hva kan jeg lage?» + ingrediens-preferanser (utelat/erstatt)

- Status: Akseptert
- Dato: 2026-06-11
- Relatert: brukerfunksjoner-sporet (ADR 0043 brukervurderinger), `packages/domain`

## Kontekst

Repo-eier ba om flere brukerfunksjoner: vurdere retter, favoritter, filterstandarder, ingrediens-
preferanser (utelat/erstatt, f.eks. alltid bytte kjøtt med tofu/bønner), og en NY funksjon: legge inn
hvilke ingredienser man har og få oppskriftsforslag rangert etter kompatibilitet (med substitusjoner/
utelatelser). Flere av disse forutsetter innlogging (Supabase Auth), men kjernelogikken er ren og kan
bygges uten tilkobling.

## Beslutning (denne PR-en – ingen auth-avhengighet)

1. **`IngredientPreferences`** (domene): personvernsvennlig modell for `excludedIngredientIds`,
   `excludedCategories` og `substitutions` (regel: erstatt en kategori ELLER en bestemt ingrediens med
   ett av flere alternativer). Ingen navn/adresse/PII.
2. **`matchRecipesByPantry`** (domene, ren funksjon): rangerer oppskrifter etter andel PÅKREVDE
   ingredienser som er dekket – tilgjengelig direkte eller via en tilgjengelig erstatning – og tar
   hensyn til utelatelser. Valgfrie ingredienser teller ikke som krav. Sortering: dekning ↓, mangler ↑.
3. **Web:** `/hva-kan-jeg-lage` – velg tilgjengelige ingredienser, valgfri «erstatt kjøtt/fisk med
   vegetariske alternativer», få rangerte forslag med mangler/erstatninger. Navigasjonslenke lagt til.

## Bevisst utsatt (krever Supabase Auth + repo-eiers prosjekt/nøkler)

- Innlogging/registrering (e-post som brukernavn, minimalt med PII), per-bruker-persistens av
  preferanser/favoritter/vurderinger, og å mate brukerens lagrede preferanser inn i matchingen og
  oppskriftsfiltrene. Se eget auth-spor.

## Konsekvenser

- Den nye «hva kan jeg lage»-funksjonen virker allerede (med eksempeldata og en demo-substitusjon),
  uten innlogging. `IngredientPreferences` + matcheren gjenbrukes når preferanser persisteres per bruker.
