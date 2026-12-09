/**
 * Calendrier cultural indicatif pour les Hauts de Madagascar.
 *
 * Ces repères sont des moyennes régionales : l'altitude, l'irrigation et la
 * variété déplacent souvent les fenêtres de deux à quatre semaines. Ils servent
 * à situer la campagne en cours, pas à déclencher un itinéraire technique.
 */

export type SeasonPhase = 'semis' | 'croissance' | 'recolte' | 'hors-saison';

export interface CropSeason {
  id: string;
  label: string;
  /** Mois de semis ou de plantation (1 = janvier). */
  sowingMonths: number[];
  /** Mois de récolte (1 = janvier). */
  harvestMonths: number[];
  /** Durée indicative du cycle, en jours. */
  cycleDays: [number, number];
  note?: string;
}

export interface CropCalendar {
  cropId: string;
  seasons: CropSeason[];
  note?: string;
}

export const MONTH_ABBR = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

const CALENDARS: readonly CropCalendar[] = [
  {
    cropId: 'riz',
    seasons: [
      {
        id: 'pluviale',
        label: 'Riz pluvial',
        sowingMonths: [11, 12],
        harvestMonths: [4, 5],
        cycleDays: [150, 180],
        note: 'Semis dès les premières pluies utiles ; repiquage possible en janvier.',
      },
      {
        id: 'contre-saison',
        label: 'Riz de contre-saison (irrigué)',
        sowingMonths: [6, 7],
        harvestMonths: [11, 12],
        cycleDays: [140, 160],
        note: 'Repose sur l’irrigation et les bas-fonds, hors saison des pluies.',
      },
    ],
    note: 'Le riz occupe l’essentiel des surfaces des Hauts ; les dates varient selon la disponibilité en eau.',
  },
  {
    cropId: 'mais',
    seasons: [
      {
        id: 'pluviale',
        label: 'Maïs pluvial',
        sowingMonths: [10, 11],
        harvestMonths: [3, 4],
        cycleDays: [120, 140],
      },
      {
        id: 'contre-saison',
        label: 'Maïs de contre-saison',
        sowingMonths: [4, 5],
        harvestMonths: [8, 9],
        cycleDays: [110, 120],
        note: 'Possible en bas-fonds ou avec irrigation d’appoint.',
      },
    ],
  },
  {
    cropId: 'ble',
    seasons: [
      {
        id: 'saison-fraiche',
        label: 'Blé de saison fraîche (irrigué)',
        sowingMonths: [5, 6],
        harvestMonths: [9, 10],
        cycleDays: [120, 130],
        note: 'Culture marginale dans les Hauts, conduite sous irrigation pendant la saison sèche.',
      },
    ],
  },
  {
    cropId: 'pommeDeTerre',
    seasons: [
      {
        id: 'saison-fraiche',
        label: 'Pomme de terre de saison fraîche',
        sowingMonths: [3, 4],
        harvestMonths: [6, 7],
        cycleDays: [90, 110],
      },
      {
        id: 'contre-saison',
        label: 'Pomme de terre de contre-saison',
        sowingMonths: [10, 11],
        harvestMonths: [1, 2],
        cycleDays: [90, 100],
        note: 'Nécessite une irrigation régulière pendant la saison des pluies.',
      },
    ],
  },
  {
    cropId: 'tomate',
    seasons: [
      {
        id: 'saison-seche',
        label: 'Tomate de saison sèche',
        sowingMonths: [3, 4, 5],
        harvestMonths: [6, 7, 8, 9],
        cycleDays: [100, 120],
        note: 'Période la plus favorable : pression fongique plus faible.',
      },
      {
        id: 'saison-pluies',
        label: 'Tomate de saison des pluies',
        sowingMonths: [9, 10],
        harvestMonths: [12, 1],
        cycleDays: [100, 110],
        note: 'Risque de mildiou élevé : privilégier variétés tolérantes et abris.',
      },
    ],
  },
];

/** Nombre de mois pour aller de `from` à `to` en avançant (0 à 11). */
function forwardDistance(from: number, to: number): number {
  return (to - from + 12) % 12;
}

export function calendarFor(cropId: string): CropCalendar | null {
  return CALENDARS.find((calendar) => calendar.cropId === cropId) ?? null;
}

/** Rend une liste de mois sous forme « nov.–déc. ». */
export function monthLabel(months: readonly number[]): string {
  if (months.length === 0) return '—';
  const sorted = [...months].sort((a, b) => a - b);
  const labels = sorted.map((month) => MONTH_ABBR[month - 1] ?? String(month));
  return labels.join(' et ');
}

/**
 * Phase de la saison pour un mois donné. Le cycle est lu dans l'ordre
 * semis → croissance → récolte, en franchissant l'année si nécessaire.
 */
export function seasonPhase(season: CropSeason, month: number): SeasonPhase {
  if (season.sowingMonths.includes(month)) return 'semis';
  if (season.harvestMonths.includes(month)) return 'recolte';

  const lastHarvestMonth = season.harvestMonths[season.harvestMonths.length - 1];
  if (lastHarvestMonth === undefined) return 'hors-saison';

  const inWindow = season.sowingMonths.some(
    (sowing) => forwardDistance(sowing, month) <= forwardDistance(sowing, lastHarvestMonth),
  );
  return inWindow ? 'croissance' : 'hors-saison';
}

export const PHASE_LABEL: Record<SeasonPhase, string> = {
  semis: 'Semis en cours',
  croissance: 'Croissance',
  recolte: 'Récolte en cours',
  'hors-saison': 'Hors saison',
};

/** Prochain mois de semis après `month` (mois courant inclus si semis). */
export function nextSowingMonth(season: CropSeason, month: number): number | null {
  if (season.sowingMonths.length === 0) return null;
  for (let offset = 0; offset < 12; offset += 1) {
    const candidate = ((month - 1 + offset) % 12) + 1;
    if (season.sowingMonths.includes(candidate)) return candidate;
  }
  return null;
}

export function monthName(month: number): string {
  return MONTH_ABBR[month - 1] ?? String(month);
}
