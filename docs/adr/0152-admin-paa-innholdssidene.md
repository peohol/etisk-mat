# ADR 0152: Admin redigerer direkte på innholdssidene; admin-flaten blir en oppgaveliste

- **Status:** Vedtatt (repo-eier-bestilling 2026-07-02)
- **Kontekst:** Admin-flaten hadde vokst til tolv seksjoner der mye var uferdig, overlappende
  eller lite brukervennlig for en ikke-teknisk innholdsredaktør. Redigering skjedde i egne
  admin-skjermer (f.eks. `/admin/recipes/[slug]/edit`), løsrevet fra siden innholdet faktisk
  vises på, og flere seksjoner (Pipeline, Ingrediensregister, Oppskrifter, Substitusjoner,
  Datalån, Kildedyr, Forslag) var rene mellomstasjoner.

## Beslutning

1. **Redigering skjer på innholdssiden.** Alt admin kan endre ved en oppskrift gjøres direkte på
   `/oppskrifter/[slug]`: detaljer (tittel/beskrivelse/porsjoner/tid), ingredienser (mengde/enhet/
   notat/fjern/legg til), byttealternativer per linje, utstyr (legg til/fjern/rekkefølge/knytt til
   steg), steg (rediger/slett/legg til/dra mellom Forberedelser–Tilbereding–Servering) og timere
   per steg – pluss skjul/vis/slett og angre. Tilsvarende på `/ingredienser/[slug]`: datalån
   (`#laan`), kildedyr (`#kildedyr`), bilde og sletting av ubrukte ingredienser. Skårer, næring og
   pris kan aldri overstyres – de beregnes alltid på nytt.

2. **`recipe_overrides` utvides med presentasjon.** Overlegget (ADR 0132) bar kun ingredienslista;
   det bærer nå også en valgfri `presentation`-kolonne (jsonb): `structuredSteps` (hele stegsettet,
   inkl. utstyr/timere per steg), `equipment` og `details`. Erstatt-semantikk, «DB vinner, bunt som
   fallback», validert mot Zod før skriving – inkl. at stegenes posisjonsbaserte ingredient-
   referanser peker innenfor overleggets egen ingrediensliste. Audit-loggen (ADR 0132 slice 6) får
   tilsvarende snapshot-kolonner, og «angre siste endring» gjenoppretter også presentasjonen
   (staleness-vakten sammenligner begge deler). `publishedRecipes()` anvender overleggene, så
   redigerte steg/utstyr gjelder også veiledet matlaging og steg-utledning.

3. **Deterministisk der det er mulig; agenter kun for ny-ingrediens.** Steg-/utstyrs-/detalj-
   redigering er ren presentasjon og lagres umiddelbart (før gikk alt slikt til agent-sporet).
   Fjerning/flytting av ingredienser remapper stegenes referanser deterministisk i stedet for å
   kaste stegsettet. Én ting krever fortsatt agentene: en NY ingrediens som ikke finnes i
   databasen – da sendes hele ønsket til pipeline-innboksen som før (ADR 0110/0116), og
   oppskriften SKJULES midlertidig (gjenbruk av ADR 0085-overlegget, med forklarende notat),
   siden den ellers ville vist innhold uten datagrunnlag. Admin viser den igjen med ett klikk.

4. **Admin-flaten holder oversikt – og sender deg dit endringen gjøres.** `/admin/gaps`
   («Mangler og forslag») er den samlede oppgavelisten: oppskrifter til vurdering (lenker til
   `/admin/pipeline/[candidateId]`, som består), ett-klikks-forslag (tidl. `/admin/gap-fill`),
   KI-foreslåtte byttealternativer (tidl. del av `/admin/substitutions`), næringslån-pekere og
   datamangler – alle med dyplenker til riktig kort (`#laan`/`#kildedyr`/`#gap-…`). Slettet:
   `/admin/pipeline` (listesiden), `/admin/gap-fill`, `/admin/substitutions`, `/admin/data-borrow`,
   `/admin/welfare-source`, `/admin/ingredient-registry`, `/admin/recipes` (liste + editor).
   Igjen står: Oversikt, Ny oppskrift, Ingrediens-review, Mangler og forslag, Kilder.

5. **Tallindikatorer og navigasjon.** Ny `/api/admin/oppgaver` (admin-gatet) teller KUN
   handlingskrevende oppgaver (venter-på-review, ubesvarte spørsmål, godkjennbare forslag,
   uhåndterte datamangler; «sendt til systemet» teller ikke, overlapp telles én gang).
   Admin-menyen ligger fast (sticky) under hovedmenyen og viser røde tallindikatorer;
   hovedmenyen får en egen «Admin»-nedtrekksgruppe (ut av «Mine sider») med totaltall på knappen
   og per-punkt-indikatorer.

6. **Angrefrist i ingrediens-review.** «Ferdig vurdert» viser kun det siste døgnets vurderinger
   (kan angres/justeres); eldre vurderinger er konklusive og forsvinner fra listen – uten dette
   ville listen vokst uten grense. Beslutningene består i databasen.

## Konsekvenser

- Én redigeringsvei per innholdstype (siden selv) – mindre duplisert UI, færre blindveier, og
  admin ser alltid endringen i kontekst.
- Overlegget er blitt oppskriftens fulle «admin-sannhet»; bunt-oppdateringer skinner bare gjennom
  for felter admin ikke har rørt. Det er tilsiktet (admin-valget skal stå seg), men betyr at en
  pipeline-forbedring av steg/utstyr ikke synes for en overstyrt oppskrift før overlegget fjernes.
- Migrasjonen `20260702150000_recipe_override_presentation.sql` må kjøres mot DEV
  (migrate-workflowen) før presentasjonsredigering virker i deployet miljø; uten den feiler
  lagringen kontrollert med feilmelding.
- `/admin/pipeline/[candidateId]` består som vurderingsside, men nås nå fra «Mangler og forslag».

## Tillegg 26.12.2026: ingrediensene følger stegteksten

Editoren endrer teksten i et steg, men ikke hvilke ingredienser steget er koblet til. Da redaktøren flyttet
oljen i gresk salat fra serveringen til blandingen, ble mengden stående på serveringen. Når overlegget brukes,
flyttes koblingen derfor til det første steget som nevner ingrediensen (`alignStepIngredientRefs`). Det gjelder
bare når ingrediensen er koblet til høyst ett steg, det steget ikke nevner den, og navnet passer på bare én
linje. Redaktørens tekst og det som er lagret, endres ikke, og regelen er den samme på nettstedet, i editoren
og i `get_recipe`.
