import {
  DEFAULT_CHECKLIST_ITEMS,
  type ReportChecklistItem,
} from '@/lib/reportFormatters';

export type SectorPackId =
  | 'standard'
  | 'it_securite'
  | 'solaire_pv'
  | 'cvc_multitech';

export type TechnicalReadingStatus = 'conforme' | 'tolerance' | 'non_conforme';

export interface TechnicalReadingItem {
  label: string;
  reference_sn: string;
  value: string;
  status: TechnicalReadingStatus;
}

export interface SectorMilestoneTemplate {
  title: string;
  description: string;
  priority: 'basse' | 'moyenne' | 'haute';
  progressRatio: number; // 0.25 .. 1.0 pour étaler les échéances jusqu'à la deadline projet
}

export interface SectorPackDefinition {
  id: SectorPackId;
  shortLabel: string;
  title: string;
  normBadge: string;
  subtitle: string;
  defaultProjectDescription: string;
  checklist: ReportChecklistItem[];
  readingTemplates: TechnicalReadingItem[];
  quickChips: string[];
  milestoneTasks: SectorMilestoneTemplate[];
}

export const READING_STATUS_META: Record<
  TechnicalReadingStatus,
  {
    label: string;
    badgeClass: string;
    pdfColor: [number, number, number];
  }
> = {
  conforme: {
    label: 'Conforme',
    badgeClass: 'border-[#CBE1D5] bg-[#EAF3EE] text-[#1E5641]',
    pdfColor: [30, 86, 65],
  },
  tolerance: {
    label: 'Sous tolérance',
    badgeClass: 'border-[#EAD4B0] bg-[#FDF4E7] text-[#9A5B13]',
    pdfColor: [154, 91, 19],
  },
  non_conforme: {
    label: 'Non conforme',
    badgeClass: 'border-[#E8B4A8] bg-[#FCECE9] text-[#8F2816]',
    pdfColor: [180, 54, 34],
  },
};

export const SECTOR_PACKS: Record<SectorPackId, SectorPackDefinition> = {
  standard: {
    id: 'standard',
    shortLabel: 'Standard B2B',
    title: 'Chantier & Prestation Technique Générique',
    normBadge: 'PV Contradictoire B2B',
    subtitle: 'Tous corps d’état, ingénierie, déploiement et prestations sur site',
    defaultProjectDescription:
      'Exécution des prestations techniques conformément au cahier des prescriptions et au bon de commande, avec contrôle qualité et réception contradictoire.',
    checklist: DEFAULT_CHECKLIST_ITEMS,
    readingTemplates: [
      {
        label: 'Équipement principal installé',
        reference_sn: '',
        value: 'Mise en service OK',
        status: 'conforme',
      },
      {
        label: 'Test fonctionnel global',
        reference_sn: '',
        value: 'Nominal',
        status: 'conforme',
      },
    ],
    quickChips: [
      'Pose et raccordement conformes au cahier des charges',
      'Essais fonctionnels réalisés en présence du client',
      'Étiquetage et repérage normalisés effectués',
      'Nettoyage complet et mise en sécurité de la zone',
    ],
    milestoneTasks: [],
  },

  it_securite: {
    id: 'it_securite',
    shortLabel: 'IT, Réseaux & Sécurité',
    title: 'Intégration IT, Fibre, Wi-Fi & Vidéosurveillance',
    normBadge: 'ISO/IEC 11801 · Fluke · CNDP',
    subtitle: 'Baies de brassage, câblage Cat6A/FO, switches PoE+, NVR & contrôle d’accès',
    defaultProjectDescription:
      'Déploiement d’infrastructure réseau et sécurité électronique : tirage câblage structuré / fibre optique, intégration baie de brassage et actifs PoE+, paramétrage VLAN/NVR et recette contradictoire certifiée.',
    checklist: [
      {
        label: 'Tests de certification liens cuivre / réflectométrie FO (Fluke / OTDR) validés',
        checked: true,
      },
      {
        label: 'Brassage structuré, passe-câbles et étiquetage normalisé des ports & rocades',
        checked: false,
      },
      {
        label: 'Alimentation secourue (Onduleur / PoE+) et test de redondance vérifiés',
        checked: false,
      },
      {
        label: 'Cadrage caméras / contrôle d’accès conforme (périmètre privé CNDP Loi 09-08)',
        checked: false,
      },
      {
        label: 'Remise de la fiche de recette, plan d’adressage et PV au responsable IT client',
        checked: false,
      },
    ],
    readingTemplates: [
      {
        label: 'Switch PoE+ / Cœur de réseau',
        reference_sn: 'S/N : ',
        value: 'Liens 1/10 Gbps UP · PoE nominal',
        status: 'conforme',
      },
      {
        label: 'Recette câblage Cat6A / Fibre OTDR',
        reference_sn: 'Rapport Fluke #',
        value: 'Atténuation < 0.3 dB — PASS',
        status: 'conforme',
      },
      {
        label: 'Enregistreur NVR / Caméras IP',
        reference_sn: 'S/N : ',
        value: 'Rétention 30j · Flux H.265 OK',
        status: 'conforme',
      },
      {
        label: 'Onduleur Rack (UPS)',
        reference_sn: 'S/N : ',
        value: '230V · Autonomie testée OK',
        status: 'conforme',
      },
    ],
    quickChips: [
      'Tirage et raccordement prises RJ45 Cat6A / tiroirs optiques terminés',
      'Certification Fluke 100 % PASS sur l’ensemble des prises testées',
      'Montage et habillage baie 19" avec étiquetage normalisé des jarretières',
      'Configuration VLANs, trunks Wi-Fi et sécurisation des accès administrateur',
      'Mise en service NVR et validation des angles de vue avec le client',
      'Test de coupure secteur sur onduleur validé sans perte de paquet',
    ],
    milestoneTasks: [
      {
        title: 'Tirage câblage structuré / fibre optique & cheminement',
        description:
          'Pose des chemins de câbles, tirage des rocades FO / câbles Cat6A et repérage aux deux extrémités.',
        priority: 'haute',
        progressRatio: 0.3,
      },
      {
        title: 'Montage baie 19", panneaux de brassage & actifs PoE+',
        description:
          'Intégration mécanique en baie, raccordement bandeaux PDU/onduleur et brassage structuré.',
        priority: 'moyenne',
        progressRatio: 0.55,
      },
      {
        title: 'Paramétrage logique (VLAN, Wi-Fi, NVR / Sécurité)',
        description:
          'Configuration réseau, segmentation VLAN, intégration des terminaux IP et durcissement sécurité.',
        priority: 'haute',
        progressRatio: 0.8,
      },
      {
        title: 'Tests de certification Fluke / OTDR & PV de recette finale',
        description:
          'Campagne de mesures contradictoires, levée des points résiduels et signature du PV de réception.',
        priority: 'haute',
        progressRatio: 1.0,
      },
    ],
  },

  solaire_pv: {
    id: 'solaire_pv',
    shortLabel: 'Solaire PV (Loi 82-21)',
    title: 'Installation Solaire Photovoltaïque & Autoproduction',
    normBadge: 'Loi 82-21 · UTE C 15-712-1',
    subtitle: 'Champs PV, coffrets DC/AC, onduleurs, terre équipotentielle & essais Voc/Riso',
    defaultProjectDescription:
      'Réalisation et mise en service d’une centrale solaire photovoltaïque en autoproduction (cadre Loi 82-21) : pose structures et modules, câblage DC anti-UV, coffrets de protection AC/DC, onduleurs et essais normatifs UTE C 15-712-1.',
    checklist: [
      {
        label: 'Continuité équipotentielle des châssis et mesure de prise de terre conformes',
        checked: true,
      },
      {
        label: 'Serrage au couple des connecteurs MC4, cheminement anti-UV et polarité DC vérifiés',
        checked: false,
      },
      {
        label: 'Mesures tension ouverte (Voc), courant (Isc) et isolement DC (Riso > seuil) validées',
        checked: false,
      },
      {
        label: 'Coffrets parafoudre AC/DC, coupure d’urgence et signalétique Loi 82-21 posés',
        checked: false,
      },
      {
        label: 'Paramétrage smart-meter / zéro-injection et portail monitoring remis au client',
        checked: false,
      },
    ],
    readingTemplates: [
      {
        label: 'Onduleur Photovoltaïque',
        reference_sn: 'S/N : ',
        value: 'Puissance nominale · Couplage OK',
        status: 'conforme',
      },
      {
        label: 'Mesures Chaîne DC — String #1 (Voc / Isc)',
        reference_sn: 'String 1',
        value: 'Voc = ___ V · Isc = ___ A',
        status: 'conforme',
      },
      {
        label: 'Résistance d’isolement DC (Riso)',
        reference_sn: 'Mégohmmètre 1000V',
        value: '> 20 MΩ (Conforme UTE C 15-712-1)',
        status: 'conforme',
      },
      {
        label: 'Valeur Prise de Terre Masses PV',
        reference_sn: 'Telluromètre',
        value: '___ Ω (< seuil réglementaire)',
        status: 'conforme',
      },
    ],
    quickChips: [
      'Pose et serrage au couple dynamométrique des structures et panneaux PV terminés',
      'Câblage solaire 6 mm² double isolation sous cheminement protégé anti-UV',
      'Installation des coffrets de protection DC (parafoudre Type 2 + sectionneur) et AC',
      'Contrôle de polarité et essais à vide Voc / Riso conformes UTE C 15-712-1',
      'Paramétrage du compteur intelligent (bridage injection Loi 82-21) opérationnel',
      'Formation du référent site à la procédure de coupure d’urgence AC/DC',
    ],
    milestoneTasks: [
      {
        title: 'Pose charpente / structures portantes & modules PV',
        description:
          'Implantation, lestage ou ancrage étanche des rails, pose des panneaux et mise à la terre des châssis.',
        priority: 'haute',
        progressRatio: 0.35,
      },
      {
        title: 'Tirage strings DC, sertissage MC4 & coffrets de protection',
        description:
          'Cheminement câbles solaires DC, pose des coffrets parafoudre/sectionneurs DC et tableau AC.',
        priority: 'moyenne',
        progressRatio: 0.65,
      },
      {
        title: 'Raccordement onduleur(s), smart-meter & réseau TGBT',
        description:
          'Pose murale des onduleurs, raccordement au TGBT client et intégration des tores de mesure.',
        priority: 'haute',
        progressRatio: 0.85,
      },
      {
        title: 'Essais réglementaires UTE C 15-712-1 (Voc, Riso, Terre) & Mise en service',
        description:
          'Relevés complets par string, activation monitoring et signature contradictoire du PV de réception.',
        priority: 'haute',
        progressRatio: 1.0,
      },
    ],
  },

  cvc_multitech: {
    id: 'cvc_multitech',
    shortLabel: 'CVC & Multi-technique',
    title: 'Génie Climatique (CVC), Froid & Maintenance GTI/GTR',
    normBadge: 'Maintenance FM · SLA GTI/GTR',
    subtitle: 'Groupes eau glacée, CTA, VRV/DRV, armoires électriques & relevés ΔT / pressions',
    defaultProjectDescription:
      'Exécution des opérations de génie climatique (CVC) et maintenance multi-technique sous engagement GTI/GTR, incluant contrôles d’étanchéité, équilibrage aéraulique/hydraulique et relevés de fonctionnement.',
    checklist: [
      {
        label: 'Consignation électrique (LOTO) et port des EPI respectés avant intervention',
        checked: true,
      },
      {
        label: 'Contrôle d’étanchéité du circuit frigorifique et des raccords hydrauliques (0 fuite)',
        checked: false,
      },
      {
        label: 'Nettoyage/remplacement des filtres, échangeurs et test d’évacuation des condensats',
        checked: false,
      },
      {
        label: 'Relevés d’intensités absorbées par phase et serrage des borniers de puissance',
        checked: false,
      },
      {
        label: 'Essai en charge (ΔT soufflage/reprise), acquittement défauts et remise en GTI/GTR',
        checked: false,
      },
    ],
    readingTemplates: [
      {
        label: 'Unité CVC / Groupe Froid / CTA',
        reference_sn: 'S/N : ',
        value: 'Marche normale sans alarme',
        status: 'conforme',
      },
      {
        label: 'Écart thermique Soufflage / Reprise (ΔT)',
        reference_sn: 'Sonde étalonnée',
        value: 'Reprise ___ °C / Soufflage ___ °C',
        status: 'conforme',
      },
      {
        label: 'Intensité absorbée Compresseur / Ventilateur',
        reference_sn: 'Pince ampèremétrique',
        value: '___ A (In nominale respectée)',
        status: 'conforme',
      },
      {
        label: 'Pressions Frigorifiques BP / HP',
        reference_sn: 'Manomètre',
        value: 'BP ___ bar / HP ___ bar',
        status: 'conforme',
      },
    ],
    quickChips: [
      'Consignation électrique effectuée et diagnostic complet de l’équipement réalisé',
      'Nettoyage haute pression des batteries condenseur/évaporateur et débouchage condensats',
      'Contrôle d’étanchéité frigorifique au détecteur électronique : aucune fuite détectée',
      'Resserage des connexions électriques de puissance et contrôle d’équilibrage des phases',
      'Essais thermodynamiques concluants : ΔT soufflage/reprise conforme aux consignes',
      'Installation remise en exploitation nominale dans le respect du délai GTR contractuel',
    ],
    milestoneTasks: [
      {
        title: 'Diagnostic technique, consignation LOTO & préparation organes',
        description:
          'Mise en sécurité électrique/hydraulique, relevé d’état initial et vérification des pièces.',
        priority: 'haute',
        progressRatio: 0.25,
      },
      {
        title: 'Intervention mécanique / frigorifique & nettoyage échangeurs',
        description:
          'Remplacement des consommables/organes défectueux, nettoyage batteries/filtres et purge.',
        priority: 'moyenne',
        progressRatio: 0.6,
      },
      {
        title: 'Contrôle d’étanchéité, resserrage électrique & équilibrage',
        description:
          'Vérification absence de fuite, contrôle d’isolement moteurs et équilibrage des débits.',
        priority: 'moyenne',
        progressRatio: 0.85,
      },
      {
        title: 'Relevés thermodynamiques (ΔT, BP/HP, Intensités) & PV de remise en service',
        description:
          'Essais en charge nominale, validation des consignes GTC et signature contradictoire du PV.',
        priority: 'haute',
        progressRatio: 1.0,
      },
    ],
  },
};

export function normalizeSectorPackId(raw?: string | null): SectorPackId {
  if (raw === 'it_securite' || raw === 'solaire_pv' || raw === 'cvc_multitech') {
    return raw;
  }
  return 'standard';
}

export function parseTechnicalReadings(raw: unknown): TechnicalReadingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => {
      const rawStatus = String(item.status ?? 'conforme');
      const status: TechnicalReadingStatus =
        rawStatus === 'tolerance' || rawStatus === 'non_conforme' ? rawStatus : 'conforme';
      return {
        label: String(item.label ?? '').trim(),
        reference_sn: String(item.reference_sn ?? '').trim(),
        value: String(item.value ?? '').trim(),
        status,
      };
    })
    .filter((r) => r.label.length > 0 || r.value.length > 0 || r.reference_sn.length > 0);
}

/**
 * Calcule automatiquement la durée d'intervention en heures (arrondie à 0.25 h près)
 * à partir des heures d'arrivée et de départ (ex: "08:30" -> "13:00" = 4.5 h).
 */
export function computeDurationFromTimes(
  arrival?: string | null,
  departure?: string | null
): number | null {
  if (!arrival || !departure) return null;
  const m1 = /^(\d{1,2}):(\d{2})$/.exec(arrival.trim());
  const m2 = /^(\d{1,2}):(\d{2})$/.exec(departure.trim());
  if (!m1 || !m2) return null;

  const startMins = Number(m1[1]) * 60 + Number(m1[2]);
  let endMins = Number(m2[1]) * 60 + Number(m2[2]);
  if (endMins <= startMins) {
    // Gestion d'une intervention de nuit passant minuit
    endMins += 24 * 60;
  }
  const diffHours = (endMins - startMins) / 60;
  if (diffHours <= 0 || diffHours > 24) return null;
  return Math.round(diffHours * 4) / 4;
}
