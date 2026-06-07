# Supabase

Migrations for databasen. **Ingen tilkobling skjer fra repoet**, og ingen hemmeligheter
ligger her. Migrations kjøres manuelt mot ditt eget Supabase-prosjekt.

## Status

- Fase 8B-1: kun `source_records` (kilderegisteret). Øvrige tabeller kommer senere
  (se `docs/architecture/database-schema.md`).

## Kjøre migrasjonen manuelt

Krever et Supabase-prosjekt og egne credentials (sett dem som miljøvariabler, aldri i repo —
se `.env.example`).

**Alternativ A – Supabase CLI:**

```bash
supabase link --project-ref <ditt-prosjekt-ref>
supabase db push
```

**Alternativ B – SQL-editoren i Supabase Studio:**

Lim inn innholdet i `migrations/20260607120000_source_records.sql` og kjør.

## Sikkerhet

- Tabellen har RLS aktivert uten policyer ⇒ kun **service-role** (server-side) har tilgang.
- Service-role-nøkkelen skal kun brukes server-side i repository-laget, aldri i klientkode.
