# ADR 20261226-yheh: Utstyrskategorier i det felles utstyrsregisteret

- Status: Akseptert. Bestilt av repo-eier 26.12.2026 (#613)
- Dato: 2026-12-26
- Bygger på: ADR 0154 (utstyrsregisteret), ADR 0145 (navngitte beholdere), ADR 0104 (strukturerte steg)

## Kontekst

Utstyret i en oppskrift er en liste med navn («2 målebegre», «liten skål til krydder»). Den ble vist flatt,
og ulikt på oppskriftssiden og i matlagingsmodusen: bare matlagingsmodusen tok med beholderne fra stegene, og
da ofte dobbelt («stor salatbolle» og «salatbolle»).

## Beslutning

1. **Kategorien hører til utstyrstypen, ikke oppskriften.** Hver type i `EQUIPMENT_VOCABULARY`
   (`packages/domain/src/equipment.ts`) har én kategori. Oppskriftene lagres som før, uten migrasjon.
2. **Én kilde for kategoriene.** `EQUIPMENT_CATEGORIES` (`packages/domain/src/equipmentCategory.ts`) har navn,
   ikon og rekkefølge: Kniver og skjæreutstyr, Redskaper, Måleutstyr, Boller, skåler og fat, Gryter og panner,
   Former og stekebrett, Kjøkkenapparater, Annet.
3. **Oppslag på endelsen.** Norske utstyrsnavn slutter på typen («eggebolle», «liten slippbelagt stekepanne»),
   så navnet slås opp på siste ledd i registeret (`equipmentTypeOf`). Nye sammensetninger får dermed riktig
   kategori uten registrering. Kontrollen av oppskrifter bruker fortsatt den strengere
   `canonicalizeEquipmentName`.
4. **Ukjent utstyr vises under «Annet»** og stopper ingenting. Utstyrssteget i pipelinen skriver ut navnene
   registeret ikke kjenner, så typen kan legges til.
5. **Samme oversikt begge steder.** `recipeEquipmentGroups` tar med beholderne fra stegene som ikke alt står på
   lista. En beholder står der når navnet eller bruken er lik («liten bolle til løk» = «løkbolle»), eller når
   lista har en ledig av samme type («2 målebegre» dekker to). Navn endres aldri.

## Alternativer

- **Kategori lagret på hver oppskrift:** må settes på nytt for hver oppskrift og kan bli ulik.
- **Eget utstyrsregister i databasen:** krever migrasjon og redigeringsside for noe som sjelden endres.

## Konsekvenser

- Ny utstyrstype legges inn ett sted, med én linje i registeret.
- Et navn som ikke slutter på typen, havner under «Annet». Prompten for veiledede steg ber derfor om navn som
  gjør det (regel R13).
