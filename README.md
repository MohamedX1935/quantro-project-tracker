# Quantro — Pilotage Chantiers & Procès-Verbaux Probants (B2B SaaS Maroc)

**Quantro** est une plateforme SaaS multi-entreprises conçue pour les **PME techniques marocaines** (IT & Sécurité, Solaire PV Loi 82-21, Maintenance CVC / Multi-technique, BET) afin de structurer l’exécution terrain, arbitrer les délais et produire des **Procès-Verbaux (PV) PDF scellés `SHA-256` en marque blanche** pour débloquer la facturation (**Loi 69-21**).

- **Production** : https://quantro-project-tracker.vercel.app
- **Guide Agents IA (reprise multi-PC)** : [`AGENTS.md`](AGENTS.md)

---

## Documentation Projet

| Document | Usage |
| :--- | :--- |
| [`AGENTS.md`](AGENTS.md) | Point d’entrée lu automatiquement par Antigravity / Claude Code / Cursor / Codex. |
| [`docs/SPRINT_STATUS_AND_HANDOFF.md`](docs/SPRINT_STATUS_AND_HANDOFF.md) | État exact des Sprints 1–3 déployés + spécification complète prête à coder du **Sprint 4 (Anti-Fraude & Lien Client 1-Clic)**. |
| [`docs/ARCHITECTURE_AND_CONVENTIONS.md`](docs/ARCHITECTURE_AND_CONVENTIONS.md) | Schéma Supabase, RLS multi-tenant, moteurs PDF/Word/CSV, PWA `IndexedDB`, design system et pièges techniques. |
| [`docs/PRODUCT_STRATEGY_AND_LEGAL.md`](docs/PRODUCT_STRATEGY_AND_LEGAL.md) | Positionnement marché PME Maroc, tarification MAD, conformité CNDP (Loi 09-08), Loi 43-20, Art. 334 C. Com. et Loi 69-21. |

---

## Démarrage rapide sur un nouveau PC

```bash
git clone https://github.com/MohamedX1935/quantro-project-tracker.git
cd quantro-project-tracker
npm install
cp .env.example .env   # Renseigner VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY
npm run dev
```

### Vérification avant déploiement

```bash
npx tsc --noEmit
npm run build
```

> Sous Windows PowerShell, utiliser `npm.cmd` et `npx.cmd` si la politique d'exécution bloque les scripts `.ps1`.
