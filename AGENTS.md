# AGENTS.md — Quantro Project Guide

Quantro is a multi-tenant B2B SaaS field execution, scheduling, extension-arbitration, and probative PV/intervention-report platform for Moroccan technical SMEs (5–150 employees).

- **Live Production**: `https://quantro-project-tracker.vercel.app`
- **GitHub Repo**: `MohamedX1935/quantro-project-tracker` (`main` auto-deploys to Vercel)
- **Supabase Project**: `Quantro` — ref `esghduvpiqcuyqmnpfwg` (`eu-west-1`, Postgres 17)
- **Vercel Project**: `quantro-project-tracker` — ID `prj_kPTUGCxeYWjOCIUxU1OwelJPXNBc`, Team `team_f6GbNup5GBL9eeqFNZX64US7`
- **User Language**: Respond to the user in clear, concise **French**. UI copy, toasts, labels, and PDF/CSV exports are strictly in **French**.

---

## Context Pointers (Read Before Acting on These Branches)

- **Resuming work, planning a sprint, or building Sprint 4 (Anti-Fraud & Remote Client Link)** → read [`docs/SPRINT_STATUS_AND_HANDOFF.md`](docs/SPRINT_STATUS_AND_HANDOFF.md).
- **Modifying Postgres schema, RLS, Edge Functions, PDF/DOCX/CSV exporters, or Offline PWA (`IndexedDB`)** → read [`docs/ARCHITECTURE_AND_CONVENTIONS.md`](docs/ARCHITECTURE_AND_CONVENTIONS.md).
- **Making product, pricing, UX copy, or Moroccan legal compliance decisions (CNDP, Loi 43-20, Loi 69-21)** → read [`docs/PRODUCT_STRATEGY_AND_LEGAL.md`](docs/PRODUCT_STRATEGY_AND_LEGAL.md).

---

## Non-Negotiable Guardrails

1. **Zero Paid External APIs**: Keep operating margins > 93 %. Implement formatting, `SHA-256` hashing (`Web Crypto API`), PDF/DOCX/CSV generation, `wa.me` WhatsApp sharing, `mailto:` notifications, and `IndexedDB` offline storage deterministically on client + Supabase. Introduce paid AI, SMS OTP, or WhatsApp Business APIs only if explicitly requested by the owner.
2. **Moroccan Legal Compliance by Design**:
   - **CNDP (Loi 09-08)**: Collect zero `CIN` (national ID) fields anywhere; record static uniform-stroke PNG signatures only (zero biometric velocity/pressure/timing data); capture GPS strictly punctually and opt-in at signature time (zero background tracking).
   - **Loi 43-20 & Art. 334 Code de commerce**: Enforce strict separation between **Word `.docx` (editable draft before sealing)** and **PDF Scellé (`SHA-256` + Audit Trail Certificate)**. Once a report is client-signed or director-validated, lock `.docx` export and core content mutations while allowing hybrid **wet-stamp (`stamped_pv_*`)** and **reserve-lifting** addenda.
3. **Multi-Tenant & Role Isolation**:
   - Every operational table is scoped by `organization_id` and protected by RLS (`private.in_same_org(...)`).
   - Within an organization, enforce **Combo A + B governance**: all `admin` users read all org projects for visibility, while only the project's `created_by` owner or `root` can mutate/validate/close it (both in RLS and UI).
4. **Design System**:
   - Preserve the editorial Warm Paper aesthetic: Warm Paper `#F6F4EF`, Obsidian `#161513` / `#181715`, brand accent default `#C84B31`, Pine `#1E5641`, 1px `#DDD8CE` borders, `Bricolage Grotesque` + `Plus Jakarta Sans` + `IBM Plex Mono`.
   - Use [`ConfirmDialog.tsx`](src/components/ConfirmDialog.tsx) for confirmations; keep `window.confirm` at zero.

---

## Environment & Tooling Gotchas (Unwritten Rules)

- **Windows PowerShell**: Execution policy blocks `.ps1` wrappers — invoke `npm.cmd` and `npx.cmd`. Push with `$env:GIT_TERMINAL_PROMPT=0; git push origin main`.
- **Supabase Migrations**: Avoid `DROP` statements in `apply_migration` SQL (host approval guard cancels `DROP`); use `CREATE OR REPLACE`, `ALTER POLICY`, and `ADD COLUMN IF NOT EXISTS`. Always mirror applied migrations as timestamped files in `supabase/migrations/`.
- **Generated Supabase Types**: When regenerating `src/integrations/supabase/types.ts`, keep `organization_id?: string` **optional** on table `Insert` types (populated automatically by `BEFORE INSERT` triggers).
- **Edge Functions**: Deploy with `npx.cmd supabase functions deploy <name> --project-ref esghduvpiqcuyqmnpfwg --no-verify-jwt --yes`.
- **Verification Gate Before Pushing**: Run `npx.cmd tsc --noEmit` and `npm.cmd run build` with 0 errors, check `supabase_mcp:get_advisors(type="security")` after any SQL change, and verify Vercel deployment reaches `READY`.

---

## Mandatory Traceability & Handoff Gate (Every Agent, Every PC)

Before pushing any feature, fix, or migration to `main`, you MUST commit documentation updates alongside the code:
1. **Log the change** at the top of [`docs/AGENT_LOG.md`](docs/AGENT_LOG.md) (date, scope, files, migrations/Edge Functions, checks run, next pending step).
2. **Sync sprint status** in [`docs/SPRINT_STATUS_AND_HANDOFF.md`](docs/SPRINT_STATUS_AND_HANDOFF.md) (move completed work to Section 1 with commit SHA and keep the active sprint spec up to date).
3. **Update architecture docs** in [`docs/ARCHITECTURE_AND_CONVENTIONS.md`](docs/ARCHITECTURE_AND_CONVENTIONS.md) whenever schema, RLS, Edge Functions, Storage, or technical gotchas change.

