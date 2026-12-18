# Configuration de sécurité à appliquer hors du code

Ces réglages ne sont pas versionnables : ils se font dans les tableaux de bord
(Supabase et Vercel, offres gratuites). À faire d'abord sur un projet de
préproduction, puis en production.

## Supabase · Authentication

| Réglage | Où | Valeur |
|---|---|---|
| Longueur minimale du mot de passe | Authentication → Providers → Email → Password | 10 |
| Exigences de caractères | même écran | « Letters and digits » |
| Protection contre les mots de passe divulgués | même écran | Activée si l'offre le permet (sinon la règle 10 car. lettres+chiffres s'applique) |
| Inscription publique | Authentication → Providers → Email | Désactivée (les comptes sont créés par la fonction `admin-users`) |
| Limites de débit | Authentication → Rate Limits | Connexions/inscriptions : 30 par 5 min et par IP ; vérifications de jetons : valeur par défaut |
| Durée du JWT | Project Settings → JWT | 3600 s (défaut) |

## Supabase · Edge Functions (secrets)

| Secret | Valeur |
|---|---|
| `ALLOWED_ORIGINS` | Liste séparée par des virgules des domaines du front, ex. `https://app.quantro.ma,https://quantro-project-tracker.vercel.app` |

Commande : `npx supabase secrets set ALLOWED_ORIGINS="https://…"`.

## Limitation de débit applicative (déjà dans le code)

- Fonction `admin-users` : 30 appels par minute et par compte (table `private.rate_limits`).
- Écritures en base : 120 créations par heure et par utilisateur sur les PV, demandes de délai, projets et tâches.

## Mots de passe

- Un compte créé sans mot de passe reçoit un mot de passe temporaire généré par le serveur, affiché une seule fois.
- Tout compte créé ou réinitialisé doit choisir son propre mot de passe à la première connexion (`app_metadata.must_change_password`).
