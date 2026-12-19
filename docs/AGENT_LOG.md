# Quantro — Agent & Engineering Activity Log

Chronological trace of all engineering sessions, deployments, migrations, and handoff points.
**Rule**: Add every new entry at the **top** of this file before pushing to `main`.

---

## 2026-12-19 — Clôture complète du Sprint 4 (Réception client distante complète, Mode Strict anti-fraude, Cachet humide & Certificat PDF)
- **Scope**: Finalisation intégrale de l'application web Quantro avant phase de tests automatisés end-to-end (Claude Cowork / Playwright) :
  1. **Contacts officiels client sur projets** (`projects.client_contact_name`, `client_contact_phone`, `client_contact_email`) dans `ProjectContext`, `CreateProjectDialog`, `ProjectDetails` et `useTaskReports`, avec bouton **Envoyer sur WhatsApp** pré-adressé (`buildClientReceptionWhatsAppUrl`) et `mailto:` pré-rempli dans `ClientReceptionPanel`.
  2. **Signature tactile + Dépôt PV tamponné (Cachet humide)** sur la page publique `/reception/:token` (`ReceptionPage.tsx`) : 2 onglets (« Signer sur mon écran » via `SignaturePad` CNDP non biométrique, ou « Déposer le PV tamponné » avec compression image Canvas / PDF ≤ 1,5 Mo), affichage horaires & relevés techniques S/N, prévisualisation signature et téléchargement du scan cacheté côté direction dans `ClientReceptionPanel`.
  3. **Mode Strict anti-fraude & Levée de réserves contradictoire** : masquage du pavé de signature sur l'appareil du technicien (`TaskReportDialog.tsx`) et du bouton `Signer client` (`TaskReportsViewer.tsx`) lorsque `organizations.reception_mode === 'strict'`, messages/statuts explicites « Correction soumise · en attente visa client » dans `LiftReservesDialog.tsx` et badges « Réceptionné à distance » / « Cachet humide » sur les cartes PV.
  4. **Canal d'authentification & signature distante dans le Certificat PDF SHA-256** (`src/lib/reportExporters.ts`) : ajout de la ligne `CANAL D'AUTHENTIFICATION CLIENT` (*Terminal personnel du client* / *Dépôt du PV tamponné au cachet humide* / *Terminal de l'intervenant sur site*), rendu de la signature distante dans la 3e colonne `VISA & CACHET CLIENT`, et statut contradictoire de levée de réserves dans l'avenant PDF.
- **DB migrations**: `20261219000100_sprint4_completion.sql` appliquée en production sur `esghduvpiqcuyqmnpfwg` (sans `DROP` : nouvelles colonnes sur `projects` et `client_receptions`, mise à jour `get_reception`, nouvelle RPC `submit_reception_v2` tout en préservant `submit_reception` 7-args pour la rétrocompatibilité des tests SQL).
- **Edge Functions**: aucune modification.
- **Checks**: `npx.cmd tsc --noEmit` (0 erreur), `npx.cmd vitest run` (63/63 tests passés sur 11 fichiers, +3 tests WhatsApp/canaux dans `reception.test.ts`), `npm.cmd run lint` (0 erreur), `npm.cmd run build` (11.25s), `supabase_mcp:get_advisors(security)` (0 erreur).
- **Next step**: Campagne complète de tests automatisés de bout en bout (Claude Cowork / Playwright) puis lancement des premiers pilotes PME 14 jours.

---

## 2026-12-19 — Synchronisation production Supabase (migration `20261218000800` + Edge Function `admin-users`)
- **Scope**: Alignement complet entre `origin/main` (`4b0d4af`) et la production Supabase (`esghduvpiqcuyqmnpfwg`) suite aux PRs #12 à #17.
- **DB migrations**: `20261218000800_reception_contact_phone.sql` appliquée en production (`get_reception` expose désormais `organization.phone` pour les boutons Appeler / WhatsApp sur `/reception/:token`).
- **Edge Functions**: `admin-users` (validation `zod`, `reset_password`, rate limiting en base) redéployée en production sur `esghduvpiqcuyqmnpfwg`.
- **Checks**: `git pull --ff-only origin main`, `npm install`, `tsc --noEmit` (0 erreur), `vitest run` (60/60 tests passés), `vite build` OK.
- **Next step**: Tests terrain en conditions réelles (`/reception/:token`, mode strict/souple, hors-ligne mobile) puis lancement des premiers pilotes PME 14 jours.

---

## 2026-12-18 — Hors ligne simplifié : cache de lecture + file d'envoi, sans licence ni serveur
- **Scope**: Demande du propriétaire : le hors ligne n'est pas une option à activer ni une licence de 14 jours. Quand le réseau manque (surtout sur mobile), on continue à saisir, tout est gardé sur l'appareil et envoyé à la base au retour du réseau ; à la relance sans réseau, on revoit les dernières données connues. PowerSync, `offline_enabled`, `sync_grants`, la licence et le bouton root « Activer le hors ligne » sont retirés. Nouveau : cache de lecture au niveau du `fetch` de supabase-js, file d'envoi IndexedDB (statut des tâches, demandes de prolongation), fusion des conflits champ par champ avec verrou `updated_at`, bandeau « Hors ligne · données de HH:MM · N modifications en attente », relecture automatique au retour du réseau.
- **Key files**: `src/lib/offline/{idb,merge,status,readCache,outbox,useOfflineSync,profileCache}.ts`, `src/integrations/supabase/client.ts`, `src/components/OfflineBanner.tsx`, `src/components/AppShell.tsx`, `src/hooks/{useEmployeeTasks,useExtensionRequests,useTaskReports,useAdminStats,useSupabaseAuth,useSafeLogout}.ts(x)`, `src/contexts/{ProjectContext,OrganizationContext}.tsx`, `src/components/{EmployeeTasks,OrganizationsManager}.tsx`, `e2e/offline.spec.ts`, `docs/HORS_LIGNE.md`. Supprimés : `powersync/`, `scripts/{validate-sync-config.mjs,powersync-test.sh,powersync-assert.mjs,offline-e2e.mjs}`, job CI `powersync`, paquets `@powersync/*`, `'wasm-unsafe-eval'` de la CSP.
- **DB migrations**: `20261218000700_offline_sync.sql` (jamais appliquée en production) et `supabase/tests/80_offline_sync.sql` supprimés. Aucune nouvelle migration.
- **Edge Functions**: aucune.
- **Checks**: `npm run lint` (0), `npm run typecheck` (0), `npx vitest run` (60/60, dont 25 nouveaux tests hors ligne), `npm run build`, `npx playwright test` (dont `e2e/offline.spec.ts` sur ordinateur et mobile : connexion, relance sans réseau avec données en cache, changement de statut hors ligne, envoi automatique au retour du réseau).
- **Next step**: étendre la liste blanche hors ligne si besoin (ex. champs de tâche côté admin) ; envoi automatique des PV en brouillon au retour du réseau.

---

## 2026-12-18 — Audit PageSpeed / SEO et corrections d'accessibilité (site privé)
- **Scope**: Audit PageSpeed Insights + Lighthouse 13 (rapport : Claude Doc « Quantro — Audit SEO et PageSpeed »). Décision du propriétaire : **le site reste privé** (robots.txt `Disallow: /` et `noindex` conservés, SEO 63 voulu). Corrections : contrastes de la page de connexion (`#C84B31` → `#B0422A` sur petit texte, `#7C7770` → `#8E8982` sur fond obsidienne, `#8E8982` → `#6E6963` en pied de page), zone `<main>` sur la connexion et sur `/reception` (chargement et erreur ; `role="alert"` déplacé sur un `div` car il masquait le repère `main`), Radix retiré des `manualChunks` (−17 Kio gzip chargés au premier affichage).
- **Key files**: `src/components/LoginPage.tsx`, `src/pages/ReceptionPage.tsx`, `vite.config.ts`.
- **DB migrations / Edge Functions**: aucune.
- **Checks**: `npm run lint`, `npm run typecheck`, `npx vitest run` (40/40), `npm run build`, Lighthouse local : connexion accessibilité 94 → 100 (mobile et ordinateur), `/reception` 98 → 100, performance 98–100.
- **Next step**: mesurer les écrans connectés (tableau de bord, projets, planning) avec Lighthouse dans un navigateur connecté.

---

## 2026-12-18 — Interface moins « générée par IA » (micro-interactions, squelettes, contact client)
- **Scope**: Application de 3 reels Instagram et d'un diaporama envoyés par le propriétaire : onglets à indicateur glissant, interrupteur « squash & stretch », menus qui s'ouvrent depuis leur déclencheur (`transform-origin` Radix), squelettes de chargement à reflet (avec délai anti-clignotement), bouton qui se transforme (envoi → chargement → validé), « maintenir pour supprimer » sur les suppressions irréversibles (compte, projet, tâche), retour tactile `active:scale` sur les boutons, `prefers-reduced-motion` respecté, ellipse typographique « … » dans les libellés. Page de réception client : boutons « Appeler » et « WhatsApp » (`tel:` / `wa.me`, gratuits) fixés en bas sur mobile.
- **Key files**: `src/index.css`, `src/components/ui/{tabs,switch,skeleton,button,dropdown-menu,popover,select,hover-card,context-menu,tooltip}.tsx`, `src/components/{LoadingSkeleton,MorphButton,HoldToConfirmButton,ConfirmDialog}.tsx`, `src/pages/ReceptionPage.tsx`, `src/lib/reception.ts` (`buildContactLinks`).
- **DB migration (NON appliquée en production)**: `20261218000800_reception_contact_phone.sql` (ajoute `organization.phone` au JSON de `get_reception`, sans `DROP`). Tant qu'elle n'est pas appliquée, la page de réception reste identique (boutons masqués).
- **Edge Functions**: aucune.
- **Checks**: `npm run lint` (0), `npm run typecheck` (0), `npm test` (43/43), `npm run build`, `npm run test:e2e` (24/24).
- **Next step**: appliquer la migration ; une future page vitrine pourra reprendre la tier list « ce qui fait appeler » (prix « à partir de », avis clients, pas de pop-up ni de chatbot).

---

## 2026-12-18 — Lot 9 : hors ligne complet (PowerSync auto-hébergé, licence 14 jours)
- **Scope**: Synchronisation hors ligne par abonnement (option `organizations.offline_enabled`, activée par le root), PowerSync Open Edition auto-hébergé sur VM gratuite, tâches terrain lisibles et modifiables sans réseau, démarrage de l'app sans réseau, licence hors ligne de 14 jours, effacement des données à la déconnexion / suspension.
- **Key files**: `supabase/migrations/20261218000700_offline_sync.sql`, `supabase/tests/80_offline_sync.sql`, `powersync/` (service, flux, docker-compose, Caddy), `src/lib/offline/*`, `src/hooks/useEmployeeTasks.ts`, `src/hooks/useSupabaseAuth.ts`, `src/hooks/useSafeLogout.tsx`, `src/components/OfflineSyncBadge.tsx`, `src/components/OrganizationsManager.tsx`, `public/sw.js`, `vite.config.ts`, `vercel.json` (`'wasm-unsafe-eval'`), `scripts/validate-sync-config.mjs`, `scripts/powersync-test.sh`, `scripts/powersync-assert.mjs`, `scripts/offline-e2e.mjs`, `docs/HORS_LIGNE_POWERSYNC.md`.
- **DB migration (NON appliquée en production)**: `20261218000700_offline_sync.sql` (`sync_grants` + triggers, garde root sur `offline_enabled`, publication `powersync`). Le rôle `powersync_role` est à créer à la main (mot de passe), voir `docs/HORS_LIGNE_POWERSYNC.md`.
- **Edge Functions**: aucune.
- **Checks**: `npm run lint` (0), `npm run typecheck` (0), `npx vitest run` (40/40), `npx playwright test` (24/24), `scripts/db-test.sh` (8 fichiers SQL OK), `node scripts/validate-sync-config.mjs` (OK), `scripts/powersync-test.sh` avec le vrai service PowerSync 1.31.1 (12 vérifications d'isolation OK), `scripts/offline-e2e.mjs` (synchro, rechargement sans réseau, changement de statut hors ligne, envoi au retour du réseau, 0 violation CSP).
- **Next step**: le propriétaire crée la VM, le domaine et le rôle `powersync_role`, applique la migration, définit `VITE_POWERSYNC_URL` et le domaine dans la CSP, puis active l'option pour une entreprise pilote.

---

## 2026-12-18 — Lots de durcissement 1 à 11 (revue sécurité, lancement web, PWA desktop, mobile Capacitor)
- **Scope**: Revue complète sécurité/qualité livrée en lots (PR #1 à #11, fusionnées ici dans `main` en une seule PR) :
  - Lot 1 : schéma multi-tenant de référence + tests d'isolation RLS exécutés sur Postgres (`scripts/db-test.sh`, `supabase/tests/*.sql`).
  - Lot 2 : comptes suspendus bloqués par la base, garde-fous d'insertion, transfert au successeur à la suppression, CORS + en-têtes de sécurité (`vercel.json`).
  - Lot 3 : scellement SHA-256 calculé par la base (`quantro-pv-v3`, les PV `quantro-pv-v2` restent vérifiables), PV scellés immuables, journal d'événements `task_report_events`.
  - Lot 7 : validation des entrées (`src/lib/validators.ts`, zod dans `admin-users`), limites de débit (`private.consume_rate_limit`), mots de passe temporaires + changement forcé (`ForcePasswordChange.tsx`).
  - Lot 5 : revue de rapport et décision de prolongation atomiques (RPC `review_task_report`, `decide_extension_request`), brouillons hors ligne isolés par utilisateur (IndexedDB v2), déconnexion sûre.
  - Lot 6 : lint à 0 et bloquant en CI, `strictNullChecks`, routes paresseuses + découpage vendor (bundle principal 910 kB → 100 kB).
  - Lot 8 : pages légales, 404 réelle, polices auto-hébergées (`@fontsource`), CSP appliquée, `AppErrorBoundary`, monitoring optionnel (Sentry/PostHog gratuits), Lighthouse CI.
  - Lot 4 : liens de réception client à usage unique `/reception/:token` (jeton haché, expiration ≤ 30 j, révocation, mode `souple`/`strict` par organisation, `client_receptions` immuable). **Couvre l'essentiel du « Sprint 4 — Anti-Fraud & Remote Client Reception »** décrit dans `SPRINT_STATUS_AND_HANDOFF.md` (voir la section 2 mise à jour).
  - Lot 11 : PWA installable comme application desktop managers, mise à jour contrôlée du service worker, cache hors ligne de l'app.
  - Lot 10 : applications Android/iOS via Capacitor 9 (`android/`, `ios/`, `capacitor.config.ts`), job CI `android` (APK debug en artefact).
- **DB migrations (NON appliquées en production)**: `20261218000100_reference_rls_policies.sql` → `20261218000600_client_reception_links.sql`. Elles contiennent des `DROP POLICY/TRIGGER IF EXISTS` idempotents : à appliquer avec `supabase db push` (CLI), pas via `apply_migration` qui annule les `DROP`. Exporter d'abord le schéma de production (`docs/SCHEMA_PRODUCTION.md`).
- **Edge Functions**: `admin-users` réécrite (zod, `reset_password`, `password_changed`) — non redéployée.
- **Checks**: `npm run typecheck` (0 erreur), `npm run lint` (0 problème), `npm test` (32/32), `npx playwright test` (24/24), `scripts/db-test.sh` (7 fichiers SQL OK), CI GitHub verte sur chaque PR (verify, database, edge-functions, lighthouse, android).
- **Next step**: le propriétaire fusionne cette PR, applique les migrations en préproduction puis production, redéploie `admin-users`, renseigne les variables listées dans `docs/LANCEMENT_WEB.md` et `docs/SECURITE_CONFIGURATION.md`. Lot 9 (hors ligne complet PowerSync) en attente du choix d'hébergement.

---

## 2026-12-18 — Multi-PC Agent Handoff & Mandatory Traceability System
- **Scope**: Created full multi-PC AI/engineer handoff documentation and mandatory traceability rules.
- **Files added/updated**: `AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/ARCHITECTURE_AND_CONVENTIONS.md`, `docs/PRODUCT_STRATEGY_AND_LEGAL.md`, `docs/SPRINT_STATUS_AND_HANDOFF.md`, `docs/AGENT_LOG.md`, `.agents/rules/mandatory-handoff-traceability.md`.
- **DB / Edge Functions**: None.
- **Checks**: Rebased cleanly on `origin/main` (`2407925`, which includes Lot 0 GitHub Actions CI + Vitest + Playwright smoke tests).
- **Next step**: Awaiting owner green light to implement **Sprint 4 — Anti-Fraud & 1-Click Remote Client Reception (`/reception/:token`)** as specified in `docs/SPRINT_STATUS_AND_HANDOFF.md`.

---

## 2026-12-06 — PDF Typography & Modal Polish (`000fa37`)
- **Scope**: Fixed WinAnsi encoding issues in jsPDF exports (`→`, `Ω`, `ΔT`, and vector checkmarks) and modal header close-button spacing.
- **Files updated**: `src/lib/reportExporters.ts`, `src/components/LiftReservesDialog.tsx`, `src/components/ClientSignatureDialog.tsx`.
- **Checks**: `npx.cmd tsc --noEmit` (0 errors), pushed to `main` & deployed on Vercel.

---

## 2026-12-05 — Sprint 3: Moroccan Sector Packs, Technical Readings S/N, Reserve Lifting v1 & Offline PWA (`2d631ab`)
- **Scope**: 3 Moroccan sector packs (*IT/Fluke*, *Solar Loi 82-21*, *HVAC GTI/GTR*) with auto-generated milestone tasks, arrival/departure times, technical readings/S-N table, reserve lifting v1, installable PWA (`manifest.webmanifest`, `sw.js`) and binary `IndexedDB` offline drafts.
- **DB Migration**: `supabase/migrations/20261205010000_sprint3_sector_packs_readings_reserves.sql` (applied on `esghduvpiqcuyqmnpfwg`).
- **Checks**: `tsc --noEmit`, `vite build`, Supabase security advisors (0 schema/RLS lints), Vercel `READY`.

---

## 2026-12-05 — Sprint 2: Probative Signature, SHA-256 Sealing, Wet-Stamp Archive, WhatsApp & Loi 69-21 CSV (`859e1aa`)
- **Scope**: Non-biometric `SignaturePad` (CNDP Loi 09-08), punctual opt-in GPS, `SHA-256` sealing + PDF Audit Certificate, Word `.docx` lock on sealed PVs, wet-stamp scan slot, `wa.me` & `mailto:` sharing, Excel Maroc CSV export with J+30 Loi 69-21 deadline.
- **DB Migration**: `supabase/migrations/20261205000500_sprint2_probative_signature_stamp_audit.sql` (applied on `esghduvpiqcuyqmnpfwg`).
- **Checks**: `tsc --noEmit`, `vite build`, Supabase security advisors (0 schema/RLS lints), Vercel `READY`.

---

## 2026-12-04 — Sprint 1: Multi-Tenant Organizations, RLS Isolation, White-Label & DAF Fields (`230463a`)
- **Scope**: `organizations` table, tenant RLS + auto-stamping triggers on all 6 tables, `root` SaaS console (MRR + 30s provisioning), `org-assets` logo bucket, White-Label PDF/DOCX branding, DAF project fields (`client_name`, `client_ice`, `po_number`).
- **DB Migration**: `supabase/migrations/20261204223500_multi_tenant_white_label_daf.sql` (applied) + `admin-users` Edge Function deployed.
- **Checks**: `tsc --noEmit`, `vite build`, Supabase security advisors, Vercel `READY`.
