# Mode hors ligne

Le mode hors ligne fonctionne pour tout le monde, d'office : pas d'option à activer,
pas de licence, pas de serveur à installer. Tout se passe sur l'appareil (IndexedDB)
et dans Supabase, gratuitement.

## Ce que voit l'utilisateur

- **Relance sans réseau** : l'application s'ouvre (service worker) et affiche les
  dernières données chargées avec du réseau. Un bandeau l'indique :
  « Hors ligne · données aujourd'hui à 20:45 ».
- **Saisie sans réseau** : les changements de statut de tâche (« À faire » ↔
  « En cours ») et les demandes de prolongation sont enregistrés sur l'appareil et
  visibles tout de suite, même après une relance. Le bandeau compte les
  modifications en attente. Les PV restent gérés par les brouillons hors ligne
  (photos, signature client).
- **Retour du réseau** : tout part automatiquement, dans l'ordre, puis les écrans se
  rafraîchissent. Message « Synchronisation terminée ».
- **Réseau lent** : après 8 secondes sans réponse, les dernières données connues
  s'affichent et sont remplacées dès que la réponse arrive.

## Conflits

Avant d'envoyer une modification faite hors ligne, l'application relit la ligne dans
la base :
- si personne ne l'a changée entre-temps, la modification est appliquée ;
- si quelqu'un a changé **un autre champ**, les deux changements sont gardés ;
- si quelqu'un a changé **le même champ** (ex. l'admin a clôturé la tâche), la
  version du serveur est gardée et l'utilisateur est prévenu (« Modifié entre-temps ») ;
- si la base refuse (droits, élément supprimé), la modification est abandonnée avec un message.

Supabase reste seul juge : la RLS et les triggers s'appliquent à chaque envoi.

## Sécurité et vie privée

- Les données gardées sont celles que l'utilisateur pouvait déjà voir en ligne.
- Données rangées par compte : deux personnes sur un même appareil ne se voient pas.
- Déconnexion : cache et modifications en attente effacés (avec avertissement s'il
  reste des envois). Le compte root ne garde rien sur l'appareil.
- Une donnée non relue depuis 30 jours sort du cache.

## Pour les développeurs

Voir `docs/ARCHITECTURE_AND_CONVENTIONS.md`, section « Mode hors ligne ».
Test de bout en bout : `e2e/offline.spec.ts`.
