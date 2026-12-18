# Lancement web : ce qui est prêt et ce qu'il reste à faire

## Fait dans le code (Lot 8)
- Pages publiques `/mentions-legales`, `/confidentialite` (loi 09-08, CNDP) et `/cgu`, liées depuis la connexion et le menu.
- Vraie page 404 pour une adresse inconnue, même sans session ; titre d'onglet propre à chaque écran.
- Application non indexée (`noindex` + `robots.txt`), car tout est derrière connexion.
- Polices hébergées avec l'application : plus aucune requête vers Google Fonts.
- Icônes PNG (iPhone 180 px, PWA 192/512 px, icône « maskable » Android).
- Content-Security-Policy **appliquée** (et non plus seulement observée), vérifiée par les tests navigateur sur le build de production servi avec les en-têtes de `vercel.json`.
- Écran d'erreur à la place d'une page blanche, et suivi d'erreurs Sentry prêt à activer.
- Mesure d'audience PostHog sans cookie prête à activer.
- Lighthouse en CI : accessibilité et bonnes pratiques ≥ 90 (bloquant), performance ≥ 80 (alerte).

## À faire avant l'ouverture (hors code)
1. **Compléter les pages légales** : chaque mention « [À compléter] » dans `src/pages/legal/legalContent.ts` (raison sociale, RC, ICE, IF, contact, région Supabase, durées de conservation, tribunal) et faire relire par un juriste.
2. **CNDP** : déclarer le traitement (et le transfert hors du Maroc si la région Supabase est à l'étranger), puis reporter le numéro dans la politique de confidentialité.
3. **Sentry** (gratuit) : créer un projet React, puis ajouter `VITE_SENTRY_DSN` dans Vercel → Settings → Environment Variables.
4. **PostHog** (gratuit, facultatif) : créer un projet EU, puis ajouter `VITE_POSTHOG_KEY` dans Vercel.
5. Vérifier une fois sur l'aperçu Vercel de la PR qu'un export PDF et Word fonctionne bien avec la CSP appliquée.

## Application mobile (Lot 10, Capacitor)
- Le même code React est embarqué dans des projets natifs `android/` et `ios/`.
- Chaque PR construit un APK Android de test (artefact `quantro-android-debug` de la CI), installable sur un téléphone pour essai.
- Développement local : `npm run mobile:android` (Android Studio) ou `npm run mobile:ios` (Xcode, sur Mac). La CLI Capacitor 9 demande Node 24.
- Ajouter `https://localhost,capacitor://localhost` au secret `ALLOWED_ORIGINS` de la fonction `admin-users`, et renseigner `VITE_PUBLIC_APP_URL` (adresse du site) pour que les liens envoyés aux clients pointent vers le web.
- **Étapes payantes, hors du code** : la publication sur Google Play coûte 25 $ une fois, et l'App Store 99 $ par an (compte Apple Developer). L'APK de test et l'installation directe sur Android restent gratuits.
