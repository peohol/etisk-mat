# ADR 0036: Fjern nytelse/hedonisme som skåringsdimensjon (erstattes av brukervurderinger)

- Status: Akseptert
- Dato: 2026-06-10
- Relatert: `docs/scoring/proposals/06-hedonisme.md` (forkastet), CLAUDE.md (skåringsdimensjoner),
  `packages/domain` (ScoreDimension), Supabase-migrasjon `20260610140000`

## Kontekst

Plattformen planla en beregnet «nytelsesskår» (hedonisme) som én av sju dimensjoner. Repo-eier har
besluttet å fjerne dimensjonen: smak/nytelse er genuint subjektivt, og en KI-/ekspertberegnet skår
ville vært synsing. Det bryter med prosjektets kjerneprinsipp om at ingen vurdering presenteres uten
kildegrunnlag. Ekte brukervurderinger sier det samme – ærligere.

## Beslutning

1. **`hedonism` fjernes fra `ScoreDimension`** i domenet (med etikett), fra skåringspakken
   (placeholder-funksjon + formelversjon + oppskriftsaggregatets eksempeldimensjon), fra UI-ets
   dimensjonslister/ikoner, og fra web-appens kort og tekster.
2. **DB-constraintene strammes inn** (`evidence_items.dimension`, `scores.dimension`) slik at
   databasen fortsetter å speile Zod-enumet; `verify.sql` håndhever at `hedonism` ikke er tillatt.
3. **Erstatning: brukervurderinger (fremtidig).** Krav besluttet av repo-eier nå, slik at de er
   sporbare når funksjonen bygges (krever database + auth, som bevisst ikke finnes i v1):
   - Kun **registrerte/innloggede** brukere kan gi vurdering.
   - **Én vurdering per bruker per oppskrift** (ny vurdering erstatter den gamle), slik at samme
     person ikke kan påvirke statistikken uforholdsmessig ved å rate samme rett flere ganger.
   - Vurderinger presenteres som det de er (antall + fordeling), ikke som en «skår» fra plattformen.
4. **Hedonisme-forslaget** (`proposals/06-hedonisme.md`) markeres som forkastet og beholdes som
   historikk.

## Konsekvenser

- Plattformens beregnede dimensjoner er nå: helse, miljø, dyrevelferd, etikk, pris, tilgjengelighet.
  Alle med kildekrav. Smak er brukernes domene.
- `RatingStars`-komponenten i UI beholdes – den skal vise brukervurderinger, ikke en beregnet skår.
- Fjerningen er en brytende endring av datakontrakten, men ingen reelle data finnes (kun
  eksempeldata i kode, aldri importert), så ingen datamigrering trengs.

## Alternativer vurdert

- **Beholde dimensjonen som «brukersnitt» i Score-modellen:** avvist – en brukerstatistikk er ikke
  en versjonert, kildebelagt formel og skal ikke se ut som en; egen modell når funksjonen bygges.
- **Beregnet smaksskår fra proxy-signaler (popularitet, krydderprofil):** avvist – synsing med
  tall på.
