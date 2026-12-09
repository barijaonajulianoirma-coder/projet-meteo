import type { DailyPoint, HourlyPoint } from '../../shared/types.js';

/**
 * Indicateurs agronomiques dérivés des prévisions Open-Meteo déjà exposées par
 * l'API. Aucun appel supplémentaire : tout est calculé à partir des séries
 * journalières et horaires du payload `forecast`.
 */

export interface CropProfile {
  id: string;
  label: string;
  /** Température de base utilisée pour les degrés-jours de croissance. */
  baseTemperature: number;
}

export const CROPS: readonly CropProfile[] = [
  { id: 'ble', label: 'Blé tendre', baseTemperature: 0 },
  { id: 'pommeDeTerre', label: 'Pomme de terre', baseTemperature: 7 },
  { id: 'mais', label: 'Maïs', baseTemperature: 10 },
  { id: 'riz', label: 'Riz', baseTemperature: 10 },
  { id: 'tomate', label: 'Tomate', baseTemperature: 10 },
  { id: 'vigne', label: 'Vigne', baseTemperature: 10 },
] as const;

export const DEFAULT_CROP_ID = 'mais';

export function findCrop(id: string): CropProfile {
  return CROPS.find((crop) => crop.id === id) ?? CROPS.find((crop) => crop.id === DEFAULT_CROP_ID)!;
}

export type FrostLevel = 'aucun' | 'risque' | 'gel';

export interface AgronomyDay {
  date: string;
  temperatureMin: number | null;
  temperatureMax: number | null;
  temperatureMean: number | null;
  precipitation: number | null;
  /** Degrés-jours de croissance du jour, jamais négatifs. */
  gdd: number | null;
  frost: FrostLevel;
}

export interface SprayWindow {
  start: string;
  end: string;
  hours: number;
  averageWind: number | null;
  averageTemperature: number | null;
}

export interface AgronomyStudy {
  crop: CropProfile;
  days: AgronomyDay[];
  /** Somme des degrés-jours sur les jours renseignés. */
  gddTotal: number;
  /** Cumul pluviométrique de la période. */
  precipitationTotal: number;
  /** Jours avec moins de 1 mm de pluie. */
  dryDays: number;
  frostDays: number;
  riskDays: number;
  /** Heures chaudes et très humides, favorables aux maladies fongiques. */
  humidHours: number;
  /** Heures respectant les conditions de pulvérisation (vent, pluie, humidité). */
  favourableHours: number;
  sprayWindows: SprayWindow[];
  firstFrostDate: string | null;
  hottestDay: { date: string; temperatureMax: number } | null;
}

export interface AgronomyOptions {
  /** Horodatage local de référence (ISO sans décalage), pour les créneaux à venir. */
  now?: string;
  /** Fenêtre d'analyse des créneaux de traitement, en heures. */
  windowHours?: number;
}

export const SPRAY_WIND_LIMIT_KMH = 15;
export const SPRAY_HUMIDITY_LIMIT = 90;
export const FUNGAL_HUMIDITY_THRESHOLD = 90;
export const FROST_RISK_THRESHOLD = 2;
export const DRY_DAY_THRESHOLD_MM = 1;

/** Une valeur numérique finie, ou `null`. */
function finite(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function dailyGdd(day: DailyPoint, baseTemperature: number): number | null {
  const mean =
    finite(day.temperatureMean) ??
    (() => {
      const min = finite(day.temperatureMin);
      const max = finite(day.temperatureMax);
      return min !== null && max !== null ? (min + max) / 2 : null;
    })();
  if (mean === null) return null;
  return Math.max(0, mean - baseTemperature);
}

export function frostLevel(temperatureMin: number | null): FrostLevel {
  if (temperatureMin === null) return 'aucun';
  if (temperatureMin <= 0) return 'gel';
  if (temperatureMin <= FROST_RISK_THRESHOLD) return 'risque';
  return 'aucun';
}

export function isFungalHour(hour: HourlyPoint): boolean {
  const humidity = finite(hour.humidity);
  const temperature = finite(hour.temperature);
  if (humidity === null || temperature === null) return false;
  return humidity >= FUNGAL_HUMIDITY_THRESHOLD && temperature >= 5 && temperature <= 30;
}

export function isFavourableSprayHour(hour: HourlyPoint): boolean {
  const wind = finite(hour.windSpeed);
  const humidity = finite(hour.humidity);
  const precipitation = finite(hour.precipitation);
  if (wind === null || humidity === null || precipitation === null) return false;
  return wind <= SPRAY_WIND_LIMIT_KMH && precipitation === 0 && humidity <= SPRAY_HUMIDITY_LIMIT;
}

/** Deux horodatages locaux consécutifs (« 2026-11-10T13:00 » puis « …T14:00 »). */
function isConsecutive(previous: string, next: string): boolean {
  const delta = Date.parse(next) - Date.parse(previous);
  return Number.isFinite(delta) && Math.abs(delta - 3_600_000) < 60_000;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Regroupe les heures favorables en créneaux contigus. Un créneau d'une seule
 * heure est conservé : il peut suffire pour un traitement ciblé.
 */
export function buildSprayWindows(hours: readonly HourlyPoint[]): SprayWindow[] {
  const windows: SprayWindow[] = [];
  let current: HourlyPoint[] = [];

  const flush = (): void => {
    if (current.length === 0) return;
    const first = current[0]!;
    const last = current[current.length - 1]!;
    windows.push({
      start: first.time,
      end: last.time,
      hours: current.length,
      averageWind: average(
        current.map((hour) => finite(hour.windSpeed)).filter((value): value is number => value !== null),
      ),
      averageTemperature: average(
        current.map((hour) => finite(hour.temperature)).filter((value): value is number => value !== null),
      ),
    });
    current = [];
  };

  for (const hour of hours) {
    if (isFavourableSprayHour(hour)) {
      const previous = current[current.length - 1];
      if (previous && !isConsecutive(previous.time, hour.time)) flush();
      current.push(hour);
    } else {
      flush();
    }
  }
  flush();

  return windows;
}

export function buildAgronomyStudy(
  daily: readonly DailyPoint[],
  hourly: readonly HourlyPoint[],
  crop: CropProfile,
  options: AgronomyOptions = {},
): AgronomyStudy {
  const windowHours = options.windowHours ?? 48;
  const now = options.now ?? hourly[0]?.time ?? '';

  const days: AgronomyDay[] = daily.map((day) => ({
    date: day.date,
    temperatureMin: finite(day.temperatureMin),
    temperatureMax: finite(day.temperatureMax),
    temperatureMean: finite(day.temperatureMean),
    precipitation: finite(day.precipitationSum),
    gdd: dailyGdd(day, crop.baseTemperature),
    frost: frostLevel(finite(day.temperatureMin)),
  }));

  const gddValues = days.map((day) => day.gdd).filter((value): value is number => value !== null);
  const gddTotal = gddValues.reduce((sum, value) => sum + value, 0);

  const precipitationValues = days
    .map((day) => day.precipitation)
    .filter((value): value is number => value !== null);

  const upcoming = hourly.filter((hour) => hour.time >= now).slice(0, windowHours);
  const sprayWindows = buildSprayWindows(upcoming);

  const firstFrostDate = days.find((day) => day.frost === 'gel')?.date ?? null;
  const hottest = days.reduce<AgronomyDay | null>((best, day) => {
    if (day.temperatureMax === null) return best;
    if (!best || best.temperatureMax === null || day.temperatureMax > best.temperatureMax) return day;
    return best;
  }, null);

  return {
    crop,
    days,
    gddTotal,
    precipitationTotal: precipitationValues.reduce((sum, value) => sum + value, 0),
    dryDays: days.filter(
      (day) => day.precipitation !== null && day.precipitation < DRY_DAY_THRESHOLD_MM,
    ).length,
    frostDays: days.filter((day) => day.frost === 'gel').length,
    riskDays: days.filter((day) => day.frost === 'risque').length,
    humidHours: upcoming.filter(isFungalHour).length,
    favourableHours: upcoming.filter(isFavourableSprayHour).length,
    sprayWindows,
    firstFrostDate,
    hottestDay:
      hottest && hottest.temperatureMax !== null
        ? { date: hottest.date, temperatureMax: hottest.temperatureMax }
        : null,
  };
}
