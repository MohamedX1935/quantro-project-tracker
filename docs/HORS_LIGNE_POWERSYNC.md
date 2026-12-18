# Hors ligne complet (Lot 9) — PowerSync auto-hébergé sur une VM gratuite

Ce document explique comment fonctionne le mode hors ligne de Quantro et comment
mettre en service le serveur de synchronisation, sans service payant.

## 1. Ce que fait le mode hors ligne

- Option d'abonnement par entreprise : `organizations.offline_enabled`. Seul le root
  peut l'activer, depuis la console SaaS (bouton « Activer le hors ligne »).
- Un collaborateur garde sur son appareil ses tâches, ses projets, ses PV, ses
  demandes de prolongation et l'annuaire de son entreprise. Un admin garde
  toutes les données opérationnelles de son entreprise.
- Sans réseau, l'application démarre quand même (profil et base locale), affiche les
  tâches et permet de passer une tâche « À faire » → « En cours ». Les PV restent
  gérés par les brouillons hors ligne du Lot 5. Tout part vers Supabase au retour
  du réseau. Supabase reste seul juge : la RLS et les triggers s'appliquent à l'envoi.
- **Licence 14 jours** : l'appareil peut travailler sans réseau 14 jours après la
  dernière synchronisation réussie avec un abonnement actif. Au-delà, les données
  locales sont effacées et il faut se reconnecter.
- Entreprise suspendue ou option coupée : la base retire les droits
  (`public.sync_grants`) et PowerSync efface les données des appareils à leur
  connexion suivante.
- Le root n'est jamais synchronisé (console multi-entreprises, en ligne seulement).
- Déconnexion : base locale et licence effacées ; l'utilisateur est prévenu s'il
  reste des modifications non envoyées.

## 2. Architecture

```
Navigateur / PWA / app Capacitor
  SQLite (WebAssembly) ── PowerSync client ──HTTPS──► VM gratuite : Caddy ─► PowerSync Open Edition
        │                                                                     │ réplication logique
        └──── envoi des modifications (supabase-js, RLS) ──► Supabase ◄───────┘ (rôle powersync_role)
```

- **Sécurité** : la réplication logique ignore la RLS. Les droits hors ligne sont
  donc calculés par la base dans `public.sync_grants` (migration
  `20261218000700_offline_sync.sql`) et chaque flux de `powersync/sync-config.yaml`
  filtre sur cette table. Les jetons sont les jetons Supabase Auth, vérifiés par
  PowerSync avec les clés publiques (JWKS) du projet.
- **Vérifié automatiquement en CI** (job `powersync`) :
  `scripts/validate-sync-config.mjs` (parseur officiel + règle « tout passe par
  sync_grants ») et `scripts/powersync-test.sh`, qui lance le vrai service PowerSync
  et vérifie ce que reçoit chaque compte (PME A/B, admin, collaborateur, root).
- **Test navigateur de bout en bout** (à la main, voir l'en-tête de
  `scripts/offline-e2e.mjs`) : synchro, rechargement sans réseau, changement de
  statut hors ligne, envoi au retour du réseau, CSP.

## 3. Ce qu'il faut (tout gratuit)

| Besoin | Service gratuit | Remarque |
| :--- | :--- | :--- |
| VM | Oracle Cloud « Always Free » (Ampere A1, 1 OCPU / 6 Go suffisent) | Voir les limites plus bas |
| Nom de domaine HTTPS | Sous-domaine DuckDNS (`quantro-sync.duckdns.org`) ou un sous-domaine de votre domaine | Certificat Let's Encrypt automatique (Caddy) |
| Logiciel | PowerSync Open Edition (Docker) + Postgres + Caddy | `powersync/docker-compose.yml` |

**Limites réelles à connaître** :
- Oracle peut récupérer une VM « Always Free » restée inactive 7 jours
  (CPU, réseau et mémoire sous 20 %). Pour l'éviter sans payer : passer le compte en
  « Pay As You Go » (carte demandée, mais rien n'est facturé tant qu'on reste dans
  les ressources Always Free), ou garder une activité régulière.
- Les ressources Always Free Ampere ont été réduites en 2026 (2 OCPU / 12 Go au total
  par compte) : largement suffisant pour PowerSync.
- La connexion directe à Supabase est en **IPv6** (l'IPv4 est une option payante) :
  la VM doit avoir une adresse IPv6 (étape 4.2).
- Supabase gratuit met en pause un projet inactif une semaine : sans effet sur un
  projet utilisé chaque jour.

## 4. Mise en service pas à pas

### 4.1 Supabase
1. Appliquer les migrations (dont `20261218000700_offline_sync.sql`) avec
   `supabase db push`. Elle crée `sync_grants`, les triggers et la publication
   `powersync`.
2. Créer le rôle de réplication (SQL Editor), avec un mot de passe fort généré :
   ```sql
   CREATE ROLE powersync_role WITH REPLICATION BYPASSRLS LOGIN PASSWORD '<mot de passe fort>';
   GRANT SELECT ON ALL TABLES IN SCHEMA public TO powersync_role;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO powersync_role;
   ```
3. Récupérer le certificat SSL (Dashboard → Database → SSL Configuration →
   Download certificate) : il deviendra `powersync/supabase-ca.crt` sur la VM.
4. Noter l'URI de **connexion directe** (`db.<ref>.supabase.co:5432`), pas le pooler.

### 4.2 VM Oracle Cloud
1. Créer une instance Ubuntu 24.04, forme `VM.Standard.A1.Flex` (1 OCPU, 6 Go).
2. Réseau : dans le VCN, activer IPv6 (VCN → « Add IPv6 CIDR block », puis sur le
   sous-réseau, puis sur la VNIC de l'instance), ajouter une route `::/0` vers
   l'Internet Gateway.
3. Liste de sécurité : ouvrir TCP 80 et 443 en entrée (IPv4 et IPv6). Sur l'image
   Ubuntu d'Oracle, ouvrir aussi le pare-feu local :
   ```bash
   sudo iptables -I INPUT 6 -p tcp -m multiport --dports 80,443 -j ACCEPT
   sudo ip6tables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
   sudo netfilter-persistent save
   ```
4. Installer Docker : `curl -fsSL https://get.docker.com | sh`.
5. Vérifier l'accès à Supabase en IPv6 : `nc -6 -vz db.<ref>.supabase.co 5432`.

### 4.3 Domaine
Créer un sous-domaine DuckDNS pointant vers l'IPv4 publique de la VM (et l'IPv6),
ou un enregistrement A/AAAA `sync.<votre-domaine>`.

### 4.4 Lancer PowerSync
```bash
git clone https://github.com/MohamedX1935/quantro-project-tracker.git
cd quantro-project-tracker/powersync
cp .env.example .env        # remplir : domaine, URI Supabase, mots de passe générés
cp ~/supabase-ca.crt .      # certificat de l'étape 4.1
docker compose --env-file .env up -d
curl https://<domaine>/probes/liveness   # doit répondre 200
```
L'API d'administration de PowerSync n'est pas exposée : Caddy ne publie que les
routes de synchronisation.

### 4.5 Application (Vercel)
1. Variable d'environnement `VITE_POWERSYNC_URL=https://<domaine>` puis redéployer.
2. Ajouter `https://<domaine>` et `wss://<domaine>` à `connect-src` dans
   `vercel.json` (CSP), puis redéployer. `script-src` autorise déjà
   `'wasm-unsafe-eval'` (SQLite en WebAssembly).
3. Console root → entreprise → « Activer le hors ligne ».

### 4.6 Mise à jour des flux
Modifier `powersync/sync-config.yaml`, lancer `node scripts/validate-sync-config.mjs`
(Node 24) et `scripts/powersync-test.sh`, puis sur la VM :
`git pull && docker compose --env-file .env restart powersync`.

## 5. Ce qui reste en ligne

- Création et validation des PV : brouillons hors ligne (Lot 5), envoyés au retour du réseau.
- Console root, gestion des utilisateurs, paramètres de l'entreprise, liens de
  réception client, demandes de prolongation côté admin.
- Écrans admin : ils lisent encore Supabase directement ; les données sont déjà
  sur l'appareil et pourront être branchées écran par écran.
