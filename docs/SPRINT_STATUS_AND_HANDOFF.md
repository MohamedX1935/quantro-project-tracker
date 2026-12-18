# Sprint Status & Engineering Handoff — Quantro

Read this document when resuming work on any machine to see exactly what is deployed in production and the exact blueprint for **Sprint 4**.

---

## 1. Completed & Deployed in Production (`main` → Vercel `READY`)

| Sprint | Key Commit(s) | Live Features |
| :--- | :--- | :--- |
| **Core Audit & Cleanup** | `2d3768c`, `ad38346`, `a47bad8` | 3-step PV wizard, real-time sidebar badges (`notifyStatsChanged`), unified 1-click "Valider & clôturer", direct deep-links Report ↔ Task ↔ Extension, Combo A+B project owner governance, `ConfirmDialog` (0 `window.confirm`), dead-code cleanup. |
| **Sprint 1 — Multi-Tenant & White-Label** | `230463a` | `organizations` + RLS isolation on all 6 tables, `root` SaaS console (MRR + 30s PME provisioning + tenant switcher), `admin-users` quota enforcement (`8/25/60`), White-Label branding (`logo`, `brand_color`, `ICE`, `RC`, `IF`, `TP`, specimen PDF), DAF project fields (`client_name`, `client_ice`, `po_number`). |
| **Sprint 2 — Probative Signature & DAF Export** | `859e1aa` | Non-biometric `SignaturePad`, on-site & deferred `ClientSignatureDialog`, punctual opt-in GPS, `SHA-256` sealing + PDF Audit Certificate, Word `.docx` lock on sealed PVs, hybrid wet-stamp archive (`stamped_pv_*`), free WhatsApp (`wa.me`) & `mailto:` sharing, Loi 69-21 accounting CSV. |
| **Sprint 3 — Sector Packs, Readings, Reserves & Offline PWA** | `2d631ab`, `000fa37` | 3 Moroccan Sector Packs (*IT/Fluke*, *Solar Loi 82-21*, *HVAC GTI/GTR*) with auto-generated milestone tasks & quick-insert chips, Arrival/Departure time window (auto duration), Technical Readings / S-N table in UI & PDF, Reserve Lifting v1 (`LiftReservesDialog` + PDF addendum), installable PWA (`manifest.webmanifest`, `sw.js`) + binary `IndexedDB` offline drafts (photos & signature), WinAnsi-safe PDF vector checkmarks. |
| **Lots de durcissement 1–11 (revue sécurité & lancement)** | PR #1–#11, fusion `claude/project-thread-qk535r-release` | Tests RLS sur Postgres, scellement SHA-256 côté base (`quantro-pv-v3`), validation + limites de débit, revues atomiques, lint/strict TS bloquants, CSP + pages légales, liens de réception client `/reception/:token`, PWA desktop, apps Android/iOS (Capacitor). **Migrations `20261218*` pas encore appliquées en production** — voir `docs/AGENT_LOG.md`. |
| **Lot 9 bis — Hors ligne simplifié (remplace PowerSync)** | PR « hors ligne simplifié » | Plus d'option par entreprise, de licence 14 jours ni de serveur PowerSync : cache de lecture des dernières données (relance sans réseau), saisies hors ligne gardées sur l'appareil et envoyées au retour du réseau (statut des tâches, demandes de prolongation, PV en brouillon), conflits fusionnés champ par champ. Voir `docs/HORS_LIGNE.md`. |

---

## 2. Next Up (Pending Owner Go-Ahead): Sprint 4 — Anti-Fraud & 1-Click Remote Client Reception (`/reception/:token`)

> **Mise à jour 2026-12-18 — déjà couvert en grande partie par le Lot 4** (migration `20261218000600_client_reception_links.sql`, `src/pages/ReceptionPage.tsx`, `src/components/ClientReceptionPanel.tsx`) :
> - fait : jeton aléatoire stocké uniquement haché (`reception_tokens.token_hash`), usage unique, expiration (≤ 30 j), révocation, employés sans accès aux liens (RLS `private.can_manage_report`), page publique sans compte, décision client (conforme / avec réserves / refus) avec nom, fonction, email, consentement, user-agent et IP, empreinte SHA-256 du PV figée dans `client_receptions` (immuable), mode `organizations.reception_mode = 'strict'` (équivalent de `strict_client_signature_mode`), limites de débit par IP et par jeton.
> - choix d'architecture : fonctions SQL `SECURITY DEFINER` (`get_reception`, `submit_reception`) appelées par `anon` au lieu d'une Edge Function `client-reception` — même isolation, sans clé service exposée ni déploiement supplémentaire.
> - reste à faire pour clore ce sprint : signature tactile + dépôt du cachet humide sur la page publique, contacts client sur `projects`, levée de réserves contradictoire (`reserve_lift_status`), canal d'authentification dans le certificat PDF, boutons WhatsApp/Email pré-adressés.

### Why Sprint 4 Exists
During Sprint 3 testing, the founder identified two real-world fraud/legal gaps:
1. A technician using their own phone can currently scribble a fake client signature on site.
2. In Reserve Lifting v1, a supplier user can unilaterally click *"Confirmer la levée des réserves"* and flip the badge to green **`Réserves levées`** without contradictory client validation.
3. Forcing 50–100 external SME clients/year to create login/password accounts creates massive adoption friction in Morocco (90 % refusal).

### Architectural Blueprint (4 Anti-Fraud Locks — Zero Paid External APIs)

#### Step 1 — Database Migration (`sprint4_remote_client_reception_antifraud`)
1. **On `public.projects`** (editable only by project owner / `root`):
   - `client_contact_name text`
   - `client_contact_phone text` (official WhatsApp phone)
   - `client_contact_email text` (official email)
2. **On `public.organizations`**:
   - `strict_client_signature_mode boolean NOT NULL DEFAULT false` (when `true`, disables on-device technician signature pad so 100 % of client signatures go through Director-issued remote links).
3. **On `public.task_reports`**:
   - `signature_channel text` (`'technician_device' | 'client_remote_link' | 'wet_stamp_upload'`)
   - `client_signature_user_agent text`
   - `reserve_lift_status text` (`null | 'en_attente_client' | 'levee_validee' | 'refusee_client'`)
   - `reserve_lift_client_signer_name text`, `reserve_lift_client_signer_role text`, `reserve_lift_client_signature_path text`, `reserve_lift_client_signed_at timestamptz`, `reserve_lift_client_comment text`
4. **New table `public.report_signature_links`**:
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE`
   - `report_id uuid NOT NULL REFERENCES public.task_reports(id) ON DELETE CASCADE`
   - `purpose text NOT NULL CHECK (purpose IN ('initial_pv', 'reserve_lift'))`
   - `token_hash text NOT NULL UNIQUE` (SHA-256 hex of raw 256-bit random token — raw token is returned ONCE to the Project Manager and never stored in plaintext!)
   - `recipient_name text`, `recipient_phone text`, `recipient_email text`
   - `created_by uuid REFERENCES public.app_users(id) ON DELETE SET NULL`
   - `expires_at timestamptz NOT NULL` (default `now() + interval '7 days'`)
   - `used_at timestamptz` (single-use lock once client submits)
   - `revoked_at timestamptz`
   - **RLS**: Only `root` or `private.is_task_project_owner(task_id)` can `SELECT`/`INSERT`/`UPDATE` links — **employees have ZERO access** so a technician can never see or open the secret URL!

#### Step 2 — Public Secure Edge Function (`client-reception`)
Because the external client has **no Supabase Auth account**, expose a single dedicated Deno Edge Function `supabase/functions/client-reception/index.ts` (deployed with `--no-verify-jwt`) using the service role key internally:
- **`GET /client-reception?token=<raw>`**:
  - Hashes `token` with SHA-256, looks up `report_signature_links` by `token_hash`, checks `revoked_at IS NULL` and `expires_at > now()`.
  - Returns ONLY sanitized public reception data: organization white-label branding + signed logo URL, project name/client/BC/ICE, report summary/times/readings/checklist, signed image URLs for attachments, reserve-lift note + proof URL (if `purpose === 'reserve_lift'`), and `alreadyUsed` state. Never leaks internal IDs, other projects, or employee private data.
- **`POST /client-reception`**:
  - Validates `token` is active & unused (`used_at IS NULL`), verifies action:
    - `purpose === 'initial_pv'`:
      - Option A: Client signs tactilely (`signatureBase64Png`, `signerName`, `signerRole`, `signerEmail`, `consentAccepted: true`, optional `deliveryDecision: 'conforme' | 'avec_reserves'`, optional `clientReservesNote`, optional `gps`) → uploads PNG to `task-reports`, updates `task_reports` with `signature_channel = 'client_remote_link'`, `client_signature_user_agent`, recomputes `integrity_sha256`, sets `sealed_at`, marks link `used_at = now()`.
      - Option B: Client uploads wet-stamp scan/photo (`stampedFileBase64`, `fileName`, `mimeType`) → uploads to `task-reports`, sets `stamped_pv_*`, `signature_channel = 'wet_stamp_upload'`, marks link `used_at = now()`.
    - `purpose === 'reserve_lift'`:
      - Client either **confirms & signs** (`decision = 'approve'`, sets `reserve_lift_status = 'levee_validee'`, stores client signature PNG + timestamp, marks link used) OR **rejects** (`decision = 'reject'`, `comment`, sets `reserve_lift_status = 'refusee_client'`, marks link used).

#### Step 3 — Public White-Label Page (`src/pages/ClientReception.tsx`, route `/reception/:token`)
- Accessible without login (add public route in `src/App.tsx` outside auth gate!).
- Branded dynamically with the SME's logo, brand color, and legal identity.
- Two clear tabs for the external client:
  1. **« Signer sur mon écran »** (`SignaturePad` + Nom/Fonction/Email + Consentement Loi 43-20 + GPS opt-in + choix *Accepter* / *Accepter avec réserves* ou *Valider / Refuser la levée*).
  2. **« Déposer le PV tamponné (Cachet humide) »** (file picker for PDF/photo).
- Once submitted (or if already used), displays a locked confirmation screen with the `SHA-256` seal.

#### Step 4 — Admin UI & Strict Policy Integration
- **`CreateProjectDialog.tsx` & `ProjectDetails.tsx`**: Add `client_contact_name`, `client_contact_phone`, `client_contact_email`.
- **`OrganizationSettings.tsx`**: Add toggle **« Mode Strict Anti-Fraude : réserver la signature client au lien certifié Direction (désactiver la signature sur le téléphone du technicien) »**.
- **`TaskReportDialog.tsx`**: Hide on-site signature pad when `organization.strict_client_signature_mode === true` (show informative notice instead).
- **`LiftReservesDialog.tsx`**: Submitting a correction sets `reserve_lift_status = 'en_attente_client'` (amber badge `Correction soumise · Attente visa client`) unless accompanied by a wet-stamp scan or client signature.
- **`TaskReportsViewer.tsx` & `ProjectTaskActions.tsx`**: Add **« Envoyer lien signature client »** button (visible only to project owner / `root`) that creates a 7-day single-use link and offers 1-click **Envoyer via WhatsApp** (pre-addressed to `project.client_contact_phone`), **Envoyer par Email**, or **Copier le lien**.
- **`reportExporters.ts`**: Display `Canal d'authentification` (`Terminal personnel du client — Lien certifié Direction` vs `Terminal de l'intervenant sur site`) + client reserve-lifting signature in the PDF Certificate.

### Completion Criteria for Sprint 4
- A technician cannot view `report_signature_links` (verified via RLS) and cannot flip a reserve to `levee_validee` unilaterally.
- Opening `/reception/<token>` in an incognito browser (logged out) loads the branded PV, accepts a tactile signature or wet-stamp upload, locks the token against replay, and updates the report + PDF Certificate cleanly.
- `npx.cmd tsc --noEmit`, `npm.cmd run build`, Supabase `get_advisors(type="security")`, and Vercel `READY` all pass.

---

## 3. Phase 2 Backlog (Post-First 15–20 Paying SMEs)

1. **Loi 69-21 Invoicing Alerts**: Flag signed PVs not yet marked as invoiced at J+20 / J+25.
2. **Project Hour-Budget Profitability**: Compare sold hours on BC vs cumulative declared PV hours.
3. **Optional Read-Only Annual Client Portal**: Out-of-quota read-only archive strictly for recurring annual FM/IT maintenance contracts.
4. **Public Integrity Verifier (`/verifier`)**: Public page where a DAF verifies a PV reference + `SHA-256` hash.
