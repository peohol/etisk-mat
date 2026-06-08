# Kildevurdering: Matvaretabellen (ernæringskandidat)

> **Dette er et beslutningsgrunnlag, ikke en godkjenning.** Ingen data er importert, ingen
> tilkobling er gjort, og status forblir `candidate`. Dokumentet forbereder en **menneskelig**
> beslutning om Matvaretabellen senere kan settes til `approved + full` for `nutrition`. Se
> `docs/source-policy/source-approval-policy.md` for selve vurderingsflyten.

## Kort konklusjon (foreløpig)

- **Anbefalt foreløpig status:** `candidate`.
- **Mulig fremtidig status:** `approved + full` for **`nutrition`**, *hvis* lisens/bruksrett blir
  vurdert som tilstrekkelig av et menneske.
- **Ikke anbefalt** brukt som kilde for **miljø, pris, dyrevelferd eller oppskrifter** – databasen er
  en næringsdatabase og dekker ikke disse dimensjonene.

## Kildeidentitet

- **Navn:** Matvaretabellen.
- **Utgiver/ansvarlig:** Mattilsynet og Helsedirektoratet, faglig drift ved Universitetet i Oslo
  (Avdeling for ernæringsvitenskap). *(Verifiser eksakt ansvarsfordeling i offisiell omtale.)*
- **URL-er:** nettsted `https://www.matvaretabellen.no`; API/dokumentasjon under samme domene
  (typisk `…/api`). *(Verifiser eksakt API-doc-URL.)*
- **Relevante endepunkter (må verifiseres mot offisiell API-dok):** liste/søk over matvarer, og
  detalj per matvare med næringsverdier per 100 g. Eksakte stier, format og parametre må bekreftes –
  ikke antatt her.
- **Kontaktadresse:** via `matvaretabellen.no`/Mattilsynet. *(Verifiser.)*
- **Geografisk relevans:** Norge.

## Teknisk egnethet

- **Finnes API?** Ja, et offentlig API ser ut til å finnes (JSON). Format og stabilitet må
  verifiseres mot offisiell dokumentasjon.
- **Stabile id-er?** Matvaretabellen bruker matvarekoder/-id-er. Sannsynlig stabile mellom utgaver,
  men dette **må verifiseres** før vi binder egne `Ingredient`-id-er til dem.
- **Kilde-/beregningsinformasjon per næringsverdi?** Tabellen oppgir tradisjonelt kilde/metode bak
  verdier (analyse vs. beregnet/importert). Må bekreftes at dette er tilgjengelig via API, slik at
  vi kan føre det videre i `EvidenceItem`/`AttributeProvenance`.
- **Versjonert API?** Ikke kjent å være eksplisitt versjonert – **behandles som uversjonert** til
  annet er bekreftet (se caveats).
- **Oppdateringsfrekvens?** Årlig utgave (se caveats).
- **Kan data mellomlagres?** Teknisk ja, men **rettighetsmessig uavklart** – se Lisens/bruksrett.
- **Snapshot-/hash-felter ved import:** ved en eventuell senere import bør vi lagre via
  `SourceMetadata`: `sourceRecordId`, `sourceVersion` (utgave/årstall), `snapshotHash` (hash av hentet
  datasett/rad), `retrievedAt`, `url`. Dette gir reproduserbarhet uten å være avhengig av live API.

## Faglig egnethet

- **Norske ingredienser/matvarer:** godt egnet – dette er den nasjonale norske matvaredatabasen.
- **Næringsdata per 100 g:** ja, dette er kjernen i tabellen, og passer vår modell (`EvidenceItem`
  med `valueBasis: "per_100g"`).
- **Faktabaserte per-porsjon-beregninger:** egnet som **inputdata** til
  `estimateRecipeNutrientsPerServing` (per 100 g × masse / porsjoner). Forutsetter approved kilde +
  `AttributeProvenance`/`EvidenceItem` med kilde – ikke gjort her.
- **Grunnlag for helseskår:** egnet **kun som inputdata**, ikke som direkte helsevurdering.
  Matvaretabellen gir næringstall, ikke helseeffekt. En helseskår krever en **separat, versjonert
  scoringmetodikk** (jf. `health@…`) som tolker tallene; databasen er ikke en slik metodikk.

## Lisens/bruksrett

*Vurder eksplisitt, men ikke konkluder sterkere enn kildene tillater. Punktene under er **åpne
spørsmål** som må avklares av et menneske før `approved + full`.*

- **Hva sier kilden om bruk?** Må leses i de offisielle bruksvilkårene. Ikke konkludert her.
- **Kreves kildeangivelse?** Etter alt å dømme ja (kildeangivelse er et vanlig krav for
  Matvaretabellen). Eksakt påkrevd attribution-tekst må bekreftes.
- **Mellomlagring?** Uavklart – må bekreftes om lokal lagring/cache av verdier er tillatt.
- **Kommersiell bruk?** Uavklart – må bekreftes.
- **Redistribusjon (vise verdier videre i appen)?** Uavklart – må bekreftes om vi kan vise
  (avledede) verdier til sluttbrukere.
- **Behov for manuell avklaring?** **Sannsynlig ja.** Anbefaling: innhent skriftlig bekreftelse fra
  Mattilsynet/Matvaretabellen på tillatt bruksomfang (mellomlagring, redistribusjon, visning av
  avledede per-porsjon-verdier) før `approved + full`.

## Foreslått `allowedUse`

- **Nå:** `metadata_only` (konservativt) – som i dagens fixture. `reference_only` kan vurderes hvis
  vi vil tillate avledet bruk uten reproduksjon, men rettighetene er ikke avklart.
- **Mulig senere:** `full` for `nutrition` – men **kun** etter en eksplisitt menneskelig
  lisensbeslutning som bekrefter mellomlagring/redistribusjon/visning.

## Foreslåtte caveats

- API-et er ikke versjonert.
- Data oppdateres årlig.
- Ingrediensmatching mot vår database kan gi feil hvis matvarekategorier blandes.
- Næringsdata er ikke det samme som helseeffekt.
- Bruk til helseskår krever separat, versjonert scoringmetodikk.
- Kildeangivelse må vises i appen.

## Minimumskrav før approval

- [ ] Lisens/bruksrett vurdert av menneske
- [ ] Tillatt bruksomfang dokumentert
- [ ] Attribution-tekst bestemt
- [ ] Snapshot-strategi bestemt
- [ ] Importbegrensning bestemt
- [ ] Mappingstrategi mot `Ingredient` definert
- [ ] Testimport med 3–5 ingredienser planlagt
- [ ] Publiserbarhetsgate testet med Matvaretabellen som approved fixture eller senere reell approved source

## Neste steg

Et menneske vurderer lisens/bruksrett og egnethet for `nutrition`. Hvis tilstrekkelig, settes
Matvaretabellen til `approved + full` for `nutrition` i en **egen, senere** PR (med attribution,
snapshot-strategi og en liten testimport) – ikke i denne.
