-- Produksjonsklargjøring Fase 1 (docs/plans/produksjonsklargjoring.md): rens brukerrettede
-- ingrediensbeskrivelser som ble skrevet med den gamle malen i packages/matvaretabellen/src/mapFood.ts
-- («Kildebasert testimport fra … . Næringsverdier per 100 g. <intern utvalgs-begrunnelse>»).
-- Ny mal (samme som koden nå genererer): «Næringsverdier fra Matvaretabellen (matvarekode X: «Y»),
-- oppgitt per 100 g.» – uten «testimport» og uten interne reviewnotater («mapping bør reviewes»).
--
-- Idempotent: WHERE-klausulen treffer kun rader som fortsatt har den gamle malen; allerede rensede
-- rader matcher ikke og røres ikke. Kun description endres – ingen faktatall, kilder eller bevis.
update ingredients
set
  description = regexp_replace(
    description,
    '^Kildebasert testimport fra Matvaretabellen \(matvarekode ([^:]+): «([^»]+)»\)\. Næringsverdier per 100 g\..*$',
    'Næringsverdier fra Matvaretabellen (matvarekode \1: «\2»), oppgitt per 100 g.'
  ),
  updated_at = now()
where description like 'Kildebasert testimport fra Matvaretabellen (matvarekode %'
  -- Sikkerhetsnett: bare rader der regexen faktisk matcher (ellers ville regexp_replace vært no-op,
  -- men vi vil heller ikke bumpe updated_at på dem).
  and description ~ '^Kildebasert testimport fra Matvaretabellen \(matvarekode ([^:]+): «([^»]+)»\)\. Næringsverdier per 100 g\.';
