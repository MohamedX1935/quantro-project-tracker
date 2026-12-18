# Aligner la base de production sur le dépôt

Le dépôt contient désormais un schéma complet et testé (`supabase/migrations` + `supabase/tests`).
Avant d'appliquer les nouvelles migrations en production, il faut comparer avec le schéma réel.

## 1. Exporter le schéma de production (gratuit, aucune donnée client)

```bash
npx supabase login
npx supabase link --project-ref esghduvpiqcuyqmnpfwg
npx supabase db dump --linked --schema public,private,storage -f schema_prod.sql
```

Le fichier `schema_prod.sql` ne contient que la structure (tables, fonctions, politiques), pas les données.

## 2. Comparer

Partager `schema_prod.sql` (ou le déposer dans le fil du projet) : les écarts avec le dépôt sont
reportés dans une migration dédiée avant tout déploiement.

## 3. Appliquer d'abord en préproduction

Créer un second projet Supabase gratuit (préproduction), y appliquer `supabase db push`, dérouler
`docs/RECETTE.md`, puis seulement appliquer en production.

## Tests locaux

```bash
PGHOST=localhost PGUSER=postgres scripts/db-test.sh
```

Le script crée une base vierge, simule l'environnement Supabase (`supabase/tests/00_supabase_stub.sql`),
applique toutes les migrations puis vérifie l'isolation entre PME rôle par rôle.
