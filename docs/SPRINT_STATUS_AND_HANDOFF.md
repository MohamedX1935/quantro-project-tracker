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
| **Sprint 4 — Anti-Fraud & Remote Client Reception (100% Clos)** | `20261219000100` | Contacts officiels client sur `projects` + boutons WhatsApp/Email pré-adressés dans `ClientReceptionPanel`, signature tactile (`SignaturePad`) et dépôt de PV tamponné (cachet humide) sur `/reception/:token` (`submit_reception_v2`), mode `strict` anti-fraude bloquant la signature sur l'appareil du technicien (`TaskReportDialog` & `TaskReportsViewer`), levée de réserves contradictoire (`LiftReservesDialog`), et canal d'authentification + signature distante intégrés au Certificat PDF `SHA-256` (`reportExporters.ts`). |

---

## 2. Sprint 4 — Completed & Live in Production (2026-12-19)

> **Statut : 100 % implémenté, migré en production (`esghduvpiqcuyqmnpfwg`) et déployé.**
> L'application web Quantro dispose désormais de l'ensemble du périmètre V1 commercialisable (Sprints 1 à 4 + Lots sécurité/hors-ligne). Prochaine étape : tests end-to-end automatisés (Claude Cowork / Playwright) puis pilotes PME 14 jours.

### Architecture Finale Déployée (Sprint 4 + Lot 4)
- **Migrations en production** : `20261218000600_client_reception_links.sql`, `20261218000800_reception_contact_phone.sql`, `20261219000100_sprint4_completion.sql`.
- **Sécurité & Anti-fraude** :
  - Jetons à usage unique hachés (`reception_tokens.token_hash`), expiration ≤ 30 j, révocation, zéro accès employé via RLS (`private.can_manage_report`).
  - RPC `SECURITY DEFINER` (`get_reception`, `submit_reception`, `submit_reception_v2`) accessibles à `anon` avec rate limiting IP/jeton et contraintes CHECK de taille sur `signature_data_url` (PNG ≤ 350 Ko) et `stamped_scan_data_url` (image/PDF ≤ 2,2 Mo).
  - Mode `organizations.reception_mode = 'strict'` : masque le pavé de signature tactile sur l'appareil du technicien (`TaskReportDialog.tsx`) et le bouton `Signer client` (`TaskReportsViewer.tsx`), et impose le visa client contradictoire pour solder les réserves (`reserveStatus()`).
- **Preuve PDF `SHA-256` (`src/lib/reportExporters.ts`)** :
  - Ligne dédiée `CANAL D'AUTHENTIFICATION CLIENT` distinguant *Terminal personnel du client (Lien certifié Direction)*, *Dépôt du PV tamponné au cachet humide (Lien certifié Direction)* et *Terminal de l'intervenant sur site*.
  - Rendu de la signature tactile distante dans la 3e colonne `VISA & CACHET CLIENT` et intégration du visa client contradictoire dans l'avenant de levée de réserves.

---

## 3. Phase 2 Backlog (Post-First 15–20 Paying SMEs)

1. **Loi 69-21 Invoicing Alerts**: Flag signed PVs not yet marked as invoiced at J+20 / J+25.
2. **Project Hour-Budget Profitability**: Compare sold hours on BC vs cumulative declared PV hours.
3. **Optional Read-Only Annual Client Portal**: Out-of-quota read-only archive strictly for recurring annual FM/IT maintenance contracts.
4. **Public Integrity Verifier (`/verifier`)**: Public page where a DAF verifies a PV reference + `SHA-256` hash.
