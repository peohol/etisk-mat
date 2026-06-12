# Kildevurdering: Etisk Mat – egne oppskrifter

- Kilde-id: `src-etisk-mat-egne-oppskrifter`
- Dimensjon: `recipe` (kun)
- Beslutning: **approved + full** (repo-eier, 2026-06-12)

## Grunnlag

Repo-eiers egne originaloppskrifter, skrevet av repo-eier selv og levert direkte til
pipeline-innboksen (`data/pipeline/inbox/`). Ingen tredjeparts opphavsrett, ingen vilkår,
ingen crawling – `retrievalMethodsAllowed: manual`.

- **Rettigheter:** fullt eierskap; publisering, omskriving og kommersiell bruk er uproblematisk.
- **Avgrensning:** godkjenningen gjelder KUN `recipe`-dimensjonen. Eventuelle faktapåstander
  (næring, miljø osv.) skal som alltid belegges av fagagentene mot egne godkjente kilder.
- **ADR 0051-gaten:** oppfyller kravet `approved` + `allowedUse: full` + `recipe` i
  `allowedForDimensions` som pipeline-innboksen forutsetter.

## Revurdering

Ingen planlagt – kilden er repo-eiers eget innhold. Trekkes tilbake ved behov ved å sette
`approvalStatus` til `restricted`/`rejected`.
