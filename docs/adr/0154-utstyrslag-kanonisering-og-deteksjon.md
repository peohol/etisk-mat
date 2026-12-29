# ADR 0154: Utstyrslag – kanonisk vokabular, toveis review-deteksjon og konsistente utstyrsnavn

- Status: akseptert (2026-07-02)
- Relatert: ADR 0052 (beholder-regler R1–R11), ADR 0064 (guided-step-generation), ADR 0102/0103
  (generalisert review-modell), ADR 0104 (strukturerte steg autoritative), ADR 0145 (navngitte
  beholdere), produksjonsklargjøringsplanen Fase 3 (`docs/plans/produksjonsklargjoring.md`).

> Endret 29.12.2026: hva som vises under steget, avgjøres nå etter
> [ADR 20261229-st09](20261229-st09-fremgangsmate-utstyr-og-ingredienslinjer-etter-praktisk-nytt.md).

## Kontekst

Utstyr har vært strukturelt tynt: frie strenger unionert fra de genererte stegene
(`deriveRecipeEquipment`), uten domenebegrep og uten kanonisering. Review-deteksjonen
(`detectEquipmentReviewIssues`) sammenlignet utstyrsnavnet naivt mot stegteksten (substring på siste
ord). Ekte pipeline-kjøringer (issue-artefaktene under `data/pipeline/issues/`) viste to feilklasser:

1. **Falske «ubrukt utstyr»-varsler:** kniv, skjærefjøl, kjøkkenvekt, måleskjeer, stekespade m.fl.
   ble flagget som ubrukt – men prompt-reglene R10/R11 holder BEVISST slike standardredskap ute av
   trinnteksten (de er implisert av handlingene «hakk», «vei», «mål opp»). Detektoren motsa altså
   promptens regler. I tillegg feilet «siste ord»-heuristikken på formålsfraser: hovedordet i
   «1 stor bolle til gulrøtter» ble «gulrøtter».
2. **Ingen deteksjon motsatt vei:** utstyr som faktisk brukes i et trinn («stek i pannen») men
   mangler på utstyrslista – et brudd på R8-kompletthet – ble aldri oppdaget.

## Beslutning

1. **Kanonisk utstyrsvokabular i domenet** (`packages/domain/src/equipment.ts`): en kuratert liste
   `EQUIPMENT_VOCABULARY` der hver utstyrstype har stabil id, bokmåls-etikett, type
   (container/cookware/tool/appliance), bøyningstolerante navnestammer (unicode-ordgrenser, så
   «panne» treffer «pannen» men ikke «langpanne», og «skål» ikke verbet «skal»), et valgfritt
   handlingsmønster (`impliedByActions`, R10: «hakk» → kniv/skjærefjøl) og et `requireListed`-flagg
   for kjernekokekar/-beholdere/ovn. `canonicalizeEquipmentName` kanoniserer frie strenger
   («3 småskåler til krydder» → `skål`) ved å strippe antall/størrelse/formålshale og velge lengste
   matchende stamme.
2. **Toveis deteksjon** i `detectEquipmentReviewIssues`:
   - `unused_equipment` (`warning`, som før): flagges nå IKKE når redskapet er implisert av en
     handling i trinnene (R10/R11) eller omtales via vokabularet/hovedordet (formålshale strippet).
     Fjerner de dokumenterte falske positivene.
   - `missing_equipment` (**ny** issue-type, `blocker`): et `requireListed`-utstyr omtales i et
     tilberedings-/forberedelsestrinn, men ingenting på utstyrslista kanoniserer til samme utstyr
     (R8-brudd). Blokkerende fordi matchingen er presis (kuratert vokabular + ordgrense); løses med
     `edit_steps`/`dismiss`/`requeue` (samme apply-lag som `unused_equipment`).
   - Detektoren mates nå med TILBEREDINGS-trinnene (strukturerte steg minus «finn frem»-stegene, som
     lister alt utstyr og ville maskert begge retninger); flat steg-liste som reserve.
3. **Prompt-kalibrering** (`guided-step-generation@0.6.0`, ny regel R13): samme substantiv for
   utstyret i trinntekst som på utstyrslista; alt kokekar/beholdere/ovn som brukes i et trinn SKAL
   stå på lista (R8); standardredskap står kun på lista (R11).

## Konsekvenser

- Færre falske review-varsler per oppskrift (målet i Fase 3: lavt, stabilt antall manuelle inngrep),
  og et reelt vern mot ukomplette utstyrslister før publisering.
- Vokabularet er bevisst avgrenset (R10-redskapene + det som er sett i kjøringer); nye typer legges
  til ved dokumenterte behov. Ukjente utstyrsnavn beholdes som frie strenger med den gamle
  (nå formåls-bevisste) heuristikken – ingen hard binding til vokabularet.
- `missing_equipment` er blokkerende: en oppskrift med utstyrs-hull går til `needs_review` i stedet
  for publisering. Bevisst valgt – R8 er en eksplisitt kompletthetsregel, og admin har ett-klikks
  løsninger (rett steg / kjør på nytt).
- `Recipe.equipment` forblir `string[]` (ingen datamodell-endring for visning); kanoniseringen er et
  analyselag. Et ev. strukturert `Equipment`-felt på oppskriften kan bygges senere på samme vokabular.
