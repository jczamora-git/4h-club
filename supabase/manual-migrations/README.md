# 4-H Club Calapan City Federation — Manual Supabase SQL Migration Guide

These SQL scripts migrate the **4-H Club Calapan City Federation** database schema and existing `.data/pglite` records to **Supabase PostgreSQL** (`kllbjlfxhgwdnhpohufx`) using the **Supabase Dashboard → SQL Editor** (no Supabase CLI required).

## Execution Order

Run each file in **Supabase Dashboard → SQL Editor** in this exact order:

| Step | File | Mode | Purpose |
| --- | --- | --- | --- |
| 1 | `00_preflight.sql` | **Read-only** | Inspects existing tables, columns, indexes, FKs, RLS policies, and storage buckets. |
| 2 | `01_initial_schema.sql` | **Modifies DB** | Creates all 20 application tables, indexes, constraints, `updated_at` triggers, `allocate_membership_number()`, and the private `media` storage bucket. |
| 3 | `02_security.sql` | **Modifies DB** | Enables RLS on all 20 tables and revokes `PUBLIC`/`anon`/`authenticated` Data API privileges (server-side Drizzle via `DATABASE_URL` retains access). |
| 4 | `03_existing_data.sql` | **Modifies DB** | Inserts exported `.data/pglite` records (preserving IDs, `4H-20261128001`, pending `NULL` IDs, settings, chapters, org charts) and resets all `SERIAL` sequences. |
| 5 | `04_verification.sql` | **Read-only** | Runs `PASS`/`FAIL` checks on tables, columns, RLS, privileges, Membership ID format/uniqueness, and row counts. |

## What Successful Execution Looks Like

- **`00_preflight.sql`**: Returns inspection tables without errors. Check if any unexpected tables already exist in `public`.
- **`01_initial_schema.sql`**: Completes with `Success. No rows returned` (or `COMMIT`).
- **`02_security.sql`**: Completes with `Success. No rows returned`.
- **`03_existing_data.sql`**: Completes with `COMMIT` and sequence `setval` outputs.
- **`04_verification.sql`**:
  - All 20 tables show `table_exists = PASS` and `rls_enabled = PASS`.
  - `anon_authenticated_privileges` shows `PASS (0 grants to anon/authenticated)`.
  - All required columns and `allocate_membership_number` show `PASS`.
  - `uniqueness_check = PASS` and `format_check = PASS` on `members`.
  - Row counts match the exported PGlite counts (e.g., `chapters = 12`, `members = 3`, `website_settings = 10`, `organization_charts = 10`, `organization_positions = 52`, `daily_membership_counters = 1`).

## How to Identify Migration Failures

- If **`01_initial_schema.sql`** fails with `already exists` or a conflicting column error, stop and check `00_preflight.sql` output — do not drop tables.
- If **`03_existing_data.sql`** fails on a foreign key or `duplicate key` error, check which statement failed and whether partial data already existed in Supabase.
- If **`04_verification.sql`** shows any `FAIL` row, copy the exact `FAIL` row and error message.

## What to Send Back After Execution

After running the scripts in Supabase SQL Editor, reply with:
1. Whether `01`, `02`, `03`, and `04` succeeded or any exact SQL error message.
2. The output of `04_verification.sql` (especially any `FAIL` rows and the row count summary).
3. Confirmation that `DATABASE_URL` (your Supabase PostgreSQL connection string) is configured in `.env.local` (for local testing) and in your **Wasmer** deployment environment variables.
