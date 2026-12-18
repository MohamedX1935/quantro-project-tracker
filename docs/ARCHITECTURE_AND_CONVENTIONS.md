# Architecture & Engineering Conventions — Quantro

Reference for any engineer or AI agent editing database migrations, RLS policies, Edge Functions, exporters, offline storage, or UI components.

---

## 1. Tech Stack & Directory Map

- **Frontend**: React 18, TypeScript 5.5, Vite 5 (SWC), Tailwind CSS 3, shadcn/ui (Radix), `react-router-dom` v6, `lucide-react`.
- **Backend**: Supabase (`esghduvpiqcuyqmnpfwg`, Postgres 17, Auth, Storage, Deno Edge Functions).
- **Client-Side Document & Crypto Engines**:
  - `jspdf` (lazy-loaded) — Branded sealed PDFs & Consolidated Project Binders (`src/lib/reportExporters.ts`)
  - `docx` (lazy-loaded) — Editable draft Word exports before sealing (`src/lib/reportExporters.ts`)
  - Native `crypto.subtle.digest('SHA-256', ...)` — Deterministic canonical report hashing (`src/lib/probativeUtils.ts`)
  - Native `IndexedDB` (`quantro_offline_db`) — Binary offline drafts with photos & signatures (`src/lib/offlineDraftStore.ts`)
  - Native PWA (`public/manifest.webmanifest`, `public/sw.js`, registered in `src/main.tsx`)

### Key Source Files

| Area | Files |
| :--- | :--- |
| **Auth & Tenant Context** | `src/contexts/AuthContext.tsx`, `src/contexts/OrganizationContext.tsx`, `src/contexts/ProjectContext.tsx` |
| **App Shell & Navigation** | `src/pages/Index.tsx`, `src/pages/ProjectDetails.tsx`, `src/components/AppShell.tsx` |
| **Super-Admin & White-Label** | `src/components/OrganizationsManager.tsx`, `src/components/OrganizationSettings.tsx`, `supabase/functions/admin-users/index.ts` |
| **Field Execution & Reports** | `src/hooks/useTaskReports.ts`, `src/hooks/useEmployeeTasks.ts`, `src/components/EmployeeTasks.tsx`, `src/components/TaskReportDialog.tsx`, `src/components/TaskReportsViewer.tsx`, `src/components/ProjectTaskActions.tsx` |
| **Probative & Sector Modules** | `src/components/SignaturePad.tsx`, `src/components/ClientSignatureDialog.tsx`, `src/components/LiftReservesDialog.tsx`, `src/lib/probativeUtils.ts`, `src/lib/sectorPacks.ts`, `src/lib/reportFormatters.ts`, `src/lib/reportExporters.ts`, `src/lib/offlineDraftStore.ts` |
| **Shared UI Primitives** | `src/components/ConfirmDialog.tsx`, `src/components/EmployeeSpecialtyPicker.tsx`, `src/components/QuantroMark.tsx` |

---

## 2. Database Schema, Multi-Tenant RLS & Triggers

All migrations live in `supabase/migrations/` in chronological order:
1. `20261203213500_project_owner_governance_rls.sql` — Project owner (`created_by`) governance + report immutability trigger.
2. `20261204223500_multi_tenant_white_label_daf.sql` — `organizations` table, `organization_id` across all 6 tables, RLS tenant isolation, `org-assets` bucket, DAF fields on `projects` (`client_name`, `client_ice`, `po_number`).
3. `20261205000500_sprint2_probative_signature_stamp_audit.sql` — 14 probative columns on `task_reports` (client signature, consent, punctual GPS, `integrity_sha256`, `sealed_at`, `stamped_pv_*`), updated `guard_task_report_update()` and storage read policy.
4. `20261205010000_sprint3_sector_packs_readings_reserves.sql` — `projects.sector_pack`, `task_reports.arrival_time`, `departure_time`, `technical_readings` (`jsonb`), and `reserve_lift*` columns.

### Roles & Security Helpers (`private` schema)
- **Roles in `public.app_users.role`**: `'root'` (SaaS Super-Admin), `'admin'` (PME Director / Project Manager), `'employee'` (Field Technician / Collaborator).
- **Default Demo Org**: `00000000-0000-4000-8000-000000000001` (`Quantro Démo Maroc`).
- **Helper Functions (`SECURITY DEFINER`, `SET search_path = ''`)**:
  - `private.is_root()`, `private.is_admin()`, `private.current_org_id()`, `private.in_same_org(uuid)`
  - `private.is_project_owner(uuid)`, `private.is_task_project_owner(uuid)`, `private.is_task_assignee(uuid)`
  - `private.can_access_org_asset(org_id_text, require_admin)`
  - `private.is_same_org_folder_owner(folder_user_id_text)`
- **Auto-Stamping Triggers**: `BEFORE INSERT` triggers automatically set `organization_id` on `projects`, `project_assignments`, `project_tasks`, `extension_requests`, and `task_reports`. Therefore, keep `organization_id?: string` **optional** on `Insert` types in `src/integrations/supabase/types.ts`.
- **Immutability Trigger (`private.guard_task_report_update()`)**:
  - `root` and the project owner (`is_task_project_owner`) have full update rights.
  - Once `OLD.review_status = 'valide'`, employees cannot mutate core report content (`summary`, `time_spent`, `arrival_time`, `departure_time`, `technical_readings`, `checklist`, `attachments`, etc.), **except** auxiliary proof attachments (`stamped_pv_*`, initial `client_signature_path` if previously null, and `reserve_lift*`).
  - Once `OLD.client_signature_path IS NOT NULL`, an employee can never overwrite it.

### Storage Buckets
- **`org-assets`** (private): `<organization_id>/logo_<timestamp>.<ext>` — readable by same-org members, writable by org admins / `root`.
- **`task-reports`** (private): `<uploader_user_id>/<task_id>/<prefix>_<timestamp>_<name>` — prefixes: attachments, `sig_` (client PNG signature), `stamped_` (wet-stamp scan), `reserve_lift_` (reserve lifting proof). Readable by same-org members via `private.is_same_org_folder_owner`.

---

## 3. Edge Function (`admin-users`)

Located at `supabase/functions/admin-users/index.ts`.
- Verifies caller JWT and role (`admin` or `root`).
- Enforces `organizations.max_users` quota (`8 / 25 / 60`) before creating users.
- Supports `create`, `update`, `delete`, and `provision_organization` (`root` only: atomically creates organization + initial admin user).
- Deploy command:
  ```powershell
  npx.cmd supabase functions deploy admin-users --project-ref esghduvpiqcuyqmnpfwg --no-verify-jwt --yes
  ```

---

## 4. Document Export & Offline Pitfalls

1. **jsPDF WinAnsi Encoding (`src/lib/reportExporters.ts`)**:
   - Standard `helvetica` / `courier` fonts only support Windows-1252 (WinAnsi).
   - Always pass dynamic text through `sanitizePdfText()` (replaces `→`, `Ω`, `ΔT`, etc.) and draw checkmarks as vector lines (`doc.line(...)`), never `doc.text('✓')`.
2. **SHA-256 Backward Compatibility (`src/lib/probativeUtils.ts`)**:
   - `computeReportSha256` uses canonical schema `quantro-pv-v2` and only appends Sprint 3 keys (`arrival_time`, `departure_time`, `technical_readings`) when non-empty, preserving exact hashes on older Sprint 2 reports.
3. **Excel Maroc CSV (`exportAccountingCsv`)**:
   - UTF-8 with BOM (`\uFEFF`), semicolon (`;`) delimiter, comma decimals for hours (`6,5`).
   - Format 15-digit Moroccan ICE values as `="00193746..."` so Excel preserves leading zeros without displaying a leading apostrophe or converting to scientific notation.
4. **PWA Service Worker (`public/sw.js`)**:
   - Registered only in `import.meta.env.PROD`.
   - Strictly ignores non-GET and cross-origin requests (`url.origin !== self.location.origin`) so Supabase Auth, REST, and Storage calls are never cached or stale.
5. **Real-Time Sidebar Badges**:
   - Call `notifyStatsChanged()` (from `src/hooks/useAdminStats.ts`) after any mutation affecting pending extensions, reports, tasks, or projects.

---

## 5. Design System Reference

- **Palette**:
  - Background / Warm Paper: `#F6F4EF`
  - Surface / Card: `#FFFFFF` (tinted surface `#FAF9F6`, muted `#EFECE6`)
  - Primary Ink / Obsidian: `#181715` / `#161513`
  - Muted Ink: `#6E6963` / `#8E8982`
  - Borders: 1px `#DDD8CE` / `#E3DFD7`
  - Default Brand Accent: `#C84B31` (overridable per organization via `organizations.brand_color`)
  - Success / Pine: `#1E5641` (bg `#EAF3EE`, border `#CBE1D5`)
  - Warning / Amber: `#9A5B13` (bg `#FDF4E7`, border `#EAD4B0`)
  - Danger / Rust: `#8F2816` / `#B43622` (bg `#FCECE9`, border `#E8B4A8`)
- **Typography**: `Bricolage Grotesque` (`font-display`), `Plus Jakarta Sans` (body), `IBM Plex Mono` (`font-mono` / `font-mono-num`).
- **Radius & Shadows**: Crisp 4px–6px corners (`rounded-[4px]` / `rounded-[5px]` / `rounded-[6px]`), flat 1px borders (`shadow-none`), zero glassmorphism or purple/indigo gradients.
