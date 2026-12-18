# Recette manuelle de non-régression

À dérouler à la fin de chaque lot, en plus de la CI (types, tests unitaires, build, tests de fumée).

- [ ] Console root : provisioning d'une PME avec son dirigeant, quotas 8 / 25 / 60, suspension et réactivation, sélecteur d'espace PME
- [ ] Gouvernance : bascule « Mes projets / Tous les projets », seul le créateur ou le root modifie, valide et clôture
- [ ] Marque blanche : logo, couleur, ICE, RC, IF, TP ; PV spécimen PDF
- [ ] Projets : client, ICE client, N° BC ; packs métiers avec génération des 4 jalons
- [ ] Planning jour / semaine / mois ; demandes de prolongation avec badge, validation et rejet motivé
- [ ] PV en 3 étapes : puces rapides, horaires, relevés S/N, photos, checklist
- [ ] Signature tactile, consentement non pré-coché, GPS ponctuel opt-in
- [ ] Validation direction, scellement SHA-256, certificat d'intégrité dans le PDF, Word verrouillé après signature
- [ ] Cachet humide, levée de réserves avec encadré avenant
- [ ] Partage WhatsApp et e-mail, export CSV Loi 69-21, dossier projet consolidé PDF
- [ ] PWA installable, brouillon hors ligne avec photos et signature, bouton « Synchroniser PV »

## Commandes

```bash
npm ci
npm run typecheck   # vérification TypeScript
npm test            # tests unitaires (Vitest)
npm run build       # build de production
npm run lint        # ESLint
npm run test:e2e    # tests de fumée Playwright (desktop + mobile)
```
