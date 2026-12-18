/**
 * Contenu des pages légales.
 * Les informations marquées « [À compléter] » dépendent de la société éditrice
 * et doivent être renseignées (et l'ensemble relu par un juriste) avant l'ouverture commerciale.
 */
export interface LegalSection {
  title: string;
  paragraphs: string[];
}

export interface LegalDocument {
  slug: 'mentions-legales' | 'confidentialite' | 'cgu';
  title: string;
  updatedAt: string;
  sections: LegalSection[];
}

const EDITOR = '[À compléter : raison sociale, forme juridique, capital]';

export const LEGAL_DOCUMENTS: LegalDocument[] = [
  {
    slug: 'mentions-legales',
    title: 'Mentions légales',
    updatedAt: '2026-12-18',
    sections: [
      {
        title: 'Éditeur du service',
        paragraphs: [
          `Quantro est édité par ${EDITOR}.`,
          'Siège social : [À compléter]. RC : [À compléter]. ICE : [À compléter]. IF : [À compléter].',
          'Directeur de la publication : [À compléter]. Contact : [À compléter : adresse e-mail].',
        ],
      },
      {
        title: 'Hébergement',
        paragraphs: [
          "Application web : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis.",
          "Base de données, authentification et fichiers : Supabase Inc., région d'hébergement [À compléter : région du projet Supabase].",
        ],
      },
      {
        title: 'Propriété intellectuelle',
        paragraphs: [
          "Le logiciel, sa marque et ses éléments graphiques sont la propriété de l'éditeur. Les données, rapports et documents saisis par les clients restent leur propriété.",
        ],
      },
    ],
  },
  {
    slug: 'confidentialite',
    title: 'Politique de confidentialité',
    updatedAt: '2026-12-18',
    sections: [
      {
        title: 'Cadre légal',
        paragraphs: [
          "Les traitements de données à caractère personnel sont réalisés conformément à la loi n° 09-08 relative à la protection des personnes physiques à l'égard du traitement des données à caractère personnel et sous le contrôle de la CNDP.",
          'Numéro de déclaration ou d’autorisation CNDP : [À compléter].',
        ],
      },
      {
        title: 'Rôles',
        paragraphs: [
          "Chaque entreprise cliente est responsable des traitements portant sur ses collaborateurs et ses clients. L'éditeur agit en tant que sous-traitant pour héberger et traiter ces données selon ses instructions.",
          "Pour les comptes d'accès des entreprises clientes, l'éditeur est responsable de traitement.",
        ],
      },
      {
        title: 'Données traitées',
        paragraphs: [
          'Comptes : identifiant, nom, prénom, e-mail professionnel, rôle, spécialité.',
          "Opérations : projets, tâches, rapports d'intervention, photos et pièces jointes, mesures techniques.",
          'Procès-verbaux : nom, fonction et e-mail du signataire, image de la signature, date et heure, position GPS au moment de la signature (avec consentement explicite).',
          'Sécurité : journaux techniques de connexion et compteurs anti-abus.',
        ],
      },
      {
        title: 'Finalités et bases légales',
        paragraphs: [
          "Exécution du contrat : gestion des comptes, suivi des chantiers, production et scellement des procès-verbaux.",
          "Intérêt légitime et obligations légales : sécurité du service, preuve des interventions, conservation comptable.",
          'Consentement : géolocalisation au moment de la signature client.',
        ],
      },
      {
        title: 'Durées de conservation',
        paragraphs: [
          "Données de compte : pendant la durée de l'abonnement, puis suppression ou anonymisation sous [À compléter] mois.",
          'Procès-verbaux scellés et pièces justificatives : [À compléter : durée retenue, par exemple 10 ans pour les pièces comptables].',
          'Brouillons hors ligne : stockés uniquement sur l’appareil, supprimés à l’envoi ou à la déconnexion.',
        ],
      },
      {
        title: 'Destinataires et transferts',
        paragraphs: [
          "Les données sont accessibles aux seuls utilisateurs autorisés de l'entreprise cliente, cloisonnée des autres entreprises.",
          "Prestataires techniques : Vercel (hébergement de l'application) et Supabase (base de données). Certains serveurs pouvant être situés hors du Maroc, le transfert est réalisé dans les conditions prévues par la loi 09-08 : [À compléter : autorisation CNDP ou garanties retenues].",
        ],
      },
      {
        title: 'Cookies et mesure d’audience',
        paragraphs: [
          "L'application n'utilise aucun cookie publicitaire. Le stockage local du navigateur sert uniquement à maintenir la session et à conserver les brouillons hors ligne.",
          'Si une mesure d’audience est activée, elle fonctionne sans cookie et sans identifiant persistant.',
        ],
      },
      {
        title: 'Vos droits',
        paragraphs: [
          "Vous disposez des droits d'accès, de rectification et d'opposition prévus par la loi 09-08. Adressez votre demande à votre employeur (entreprise cliente) ou à l'éditeur : [À compléter : adresse e-mail].",
          'Vous pouvez également saisir la CNDP (www.cndp.ma).',
        ],
      },
    ],
  },
  {
    slug: 'cgu',
    title: "Conditions générales d'utilisation",
    updatedAt: '2026-12-18',
    sections: [
      {
        title: 'Objet',
        paragraphs: [
          "Les présentes conditions régissent l'utilisation de Quantro, service de suivi de projets, d'interventions terrain et de procès-verbaux électroniques, par les utilisateurs habilités par une entreprise cliente.",
        ],
      },
      {
        title: 'Accès et comptes',
        paragraphs: [
          "Les comptes sont créés par l'entreprise cliente. Chaque utilisateur est responsable de la confidentialité de son mot de passe et doit remplacer le mot de passe temporaire reçu lors de sa première connexion.",
          "L'accès peut être suspendu en cas d'abonnement inactif, d'usage abusif ou de risque pour la sécurité du service.",
        ],
      },
      {
        title: 'Procès-verbaux et valeur probante',
        paragraphs: [
          "Chaque procès-verbal signé est scellé par une empreinte SHA-256 calculée par le serveur et horodatée. Toute modification ultérieure est refusée et le contrôle d'intégrité permet de vérifier qu'il n'a pas été altéré.",
          "La valeur juridique d'une signature électronique simple est appréciée au regard de la loi n° 53-05 relative à l'échange électronique de données juridiques. Elle ne constitue pas une signature électronique sécurisée au sens de cette loi.",
        ],
      },
      {
        title: 'Obligations des utilisateurs',
        paragraphs: [
          'Saisir des informations exactes, ne téléverser que des fichiers autorisés (photos et PDF) et ne pas tenter de contourner les contrôles de sécurité.',
        ],
      },
      {
        title: 'Disponibilité et responsabilité',
        paragraphs: [
          "L'éditeur met en œuvre des moyens raisonnables pour assurer la disponibilité et la sécurité du service, sans garantie d'absence d'interruption. Les conditions commerciales (prix, engagement de service) figurent au contrat d'abonnement.",
        ],
      },
      {
        title: 'Droit applicable',
        paragraphs: [
          'Les présentes conditions sont soumises au droit marocain. Tribunal compétent : [À compléter].',
        ],
      },
    ],
  },
];
