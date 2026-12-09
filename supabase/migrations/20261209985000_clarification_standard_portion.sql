-- ADR 0184 pkt. 8: repo-eier valgte 2026-12-09 18:42 UTC på beslutningskortet «Hvordan skal mengden for
-- tilbehør «til servering» settes?» svaret «Standardporsjon fra kilde». Det er svar 1 («Fast mengde per
-- porsjon») i regel de91d7cf, som til nå var avgjort med fritekst («anslå») uten valgt svar. Regelen får
-- valgt svar 1 og `grants: ["standard_portion"]`, så agentene kan sette mengden til den
-- standardporsjonen koden regner ut fra Matvaretabellen. Tallet står aldri i regelen. Det opprinnelige
-- fritekstsvaret beholdes i svaret, så det fremgår hva som ble overstyrt og hvorfor.
-- Kjøres MOT DEV via GitHub Actions (migrate-supabase-development.yml).
--
-- Bundet til id, status decided og at intet svar er valgt ennå (idempotent).
update agent_clarifications
set options = jsonb_set(options, '{1,grants}', '["standard_portion"]'::jsonb),
    chosen_option = 1,
    answer = (options -> 1 ->> 'label') || ': ' || (options -> 1 ->> 'consequence')
      || ' Merknad: Valgt av repo-eier på beslutningskort 2026-12-09 («Standardporsjon fra kilde»): '
      || 'én kildebelagt standardporsjon per person, regnet ut av koden fra Matvaretabellen.'
      || ' Tidligere fritekstsvar (erstattet av beslutningskortet): ' || coalesce(answer, '(tomt)'),
    updated_at = now()
where id = 'de91d7cf-0b93-4d6b-8b90-d6e2e870ae71'
  and status = 'decided'
  and chosen_option is null
  and jsonb_array_length(options) > 1
  and not (options -> 1 ? 'grants');
