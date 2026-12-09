import type { DailyPoint, ForecastPayload, HourlyPoint, NullableNumber } from '../../shared/types.js';
import type { CoordinatePreset } from '../coordinates.js';

/** Périodes proposées, exprimées en jours calendaires de prévision. */
export type AnalysisDays = 1 | 3 | 7;

export const ANALYSIS_PERIODS: { days: AnalysisDays; label: string; short: string }[] = [
  { days: 1, label: '24 heures', short: '24 h' },
  { days: 3, label: '3 jours', short: '3 j' },
  { days: 7, label: '7 jours', short: '7 j' },
];

/** Palette stable, une couleur par ville suivie. */
const CITY_COLORS: Record<string, string> = {
  Antananarivo: '#00d9ff',
  Toamasina: '#00e5b0',
  Fianarantsoa: '#a855f7',
  Antsiranana: '#fbbf24',
  Toliara: '#fb923c',
  Mahajanga: '#168bff',
};

const FALLBACK_COLORS = ['#00d9ff', '#00e5b0', '#a855f7', '#fbbf24', '#fb923c', '#168bff'];

export function cityColor(name: string): string {
  return CITY_COLORS[name] ?? FALLBACK_COLORS[hashName(name) % FALLBACK_COLORS.length]!;
}

function hashName(name: string): number {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) {
    hash = (hash * 31 + name.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function isFiniteNumber(value: NullableNumber | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Heures de la période, depuis le début du jour local couvert par l'API. */
export function periodHours(data: ForecastPayload, days: AnalysisDays): HourlyPoint[] {
  return data.hourly.slice(0, days * 24);
}

/** Jours calendaires de la période, dans l'ordre fourni par l'API. */
export function periodDays(data: ForecastPayload, days: AnalysisDays): DailyPoint[] {
  return data.daily.slice(0, days);
}

export function sumFinite(values: readonly NullableNumber[]): number | null {
  let total = 0;
  let count = 0;
  for (const value of values) {
    if (isFiniteNumber(value)) {
      total += value;
      count += 1;
    }
  }
  return count === 0 ? null : total;
}

/**
 * Cumul uniquement si toutes les valeurs de la période sont présentes.
 * Un total partiel serait trompeur pour comparer des villes.
 */
export function sumComplete(values: readonly NullableNumber[]): number | null {
  if (values.length === 0) return null;
  if (values.some((value) => !isFiniteNumber(value))) return null;
  return values.reduce<number>((total, value) => total + (value as number), 0);
}

export function minFinite(values: readonly NullableNumber[]): number | null {
  const finite = values.filter(isFiniteNumber);
  return finite.length === 0 ? null : Math.min(...finite);
}

export function maxFinite(values: readonly NullableNumber[]): number | null {
  const finite = finiteValues(values);
  return finite.length === 0 ? null : Math.max(...finite);
}

function finiteValues(values: readonly NullableNumber[]): number[] {
  return values.filter(isFiniteNumber);
}

export interface CitySummary {
  current: number | null;
  apparent: number | null;
  min: number | null;
  max: number | null;
  humidity: number | null;
  windSpeed: number | null;
  currentPrecipitation: number | null;
  /** Cumul des précipitations journalières sur la période. */
  precipitationTotal: number | null;
  wetDays: number;
  daysWithData: number;
  hoursWithData: number;
  periodHours: number;
}

/**
 * Résume une ville sur la période. Les valeurs absentes restent `null` :
 * aucun zéro ni interpolation n'est fabriqué.
 */
export function summarizeCity(data: ForecastPayload, days: AnalysisDays): CitySummary {
  const daily = periodDays(data, days);
  const hours = periodHours(data, days);
  return {
    current: data.current?.temperature ?? null,
    apparent: data.current?.apparentTemperature ?? null,
    min: minFinite(daily.map((day) => day.temperatureMin)),
    max: maxFinite(daily.map((day) => day.temperatureMax)),
    humidity: data.current?.humidity ?? null,
    windSpeed: data.current?.windSpeed ?? null,
    currentPrecipitation: data.current?.precipitation ?? null,
    precipitationTotal: sumComplete(daily.map((day) => day.precipitationSum)),
    wetDays: daily.filter((day) => isFiniteNumber(day.precipitationSum) && day.precipitationSum > 0).length,
    daysWithData: daily.filter(
      (day) =>
        isFiniteNumber(day.temperatureMin) ||
        isFiniteNumber(day.temperatureMax) ||
        isFiniteNumber(day.precipitationSum),
    ).length,
    hoursWithData: hours.filter((hour) => isFiniteNumber(hour.temperature)).length,
    periodHours: hours.length,
  };
}

export interface TemperatureSeriesDefinition {
  key: string;
  name: string;
  color: string;
}

export interface TemperatureSeriesPoint {
  time: string;
  [key: string]: string | number | null;
}

/**
 * Fusionne les séries horaires de plusieurs villes sur un axe temporel commun.
 * Une heure absente chez une ville vaut `null` : la courbe est interrompue au
 * lieu d'être prolongée artificiellement.
 */
export function buildTemperatureSeries(
  entries: readonly { city: CoordinatePreset; data: ForecastPayload | null }[],
  days: AnalysisDays,
): { points: TemperatureSeriesPoint[]; series: TemperatureSeriesDefinition[] } {
  const definitions: TemperatureSeriesDefinition[] = [];
  const valuesBySeries = new Map<string, Map<string, number>>();
  const times = new Set<string>();

  entries.forEach((entry, index) => {
    if (!entry.data) return;
    const values = new Map<string, number>();
    for (const hour of periodHours(entry.data, days)) {
      if (!isFiniteNumber(hour.temperature)) continue;
      values.set(hour.time, hour.temperature);
      times.add(hour.time);
    }
    if (values.size === 0) return;
    const key = `temperature_${index}`;
    definitions.push({ key, name: entry.city.name, color: cityColor(entry.city.name) });
    valuesBySeries.set(key, values);
  });

  const sortedTimes = [...times].sort();
  const points = sortedTimes.map((time) => {
    const point: TemperatureSeriesPoint = { time };
    for (const definition of definitions) {
      point[definition.key] = valuesBySeries.get(definition.key)?.get(time) ?? null;
    }
    return point;
  });

  return { points, series: definitions };
}

export interface TemperatureBarRow {
  city: string;
  current: number | null;
  apparent: number | null;
  min: number | null;
  max: number | null;
  color: string;
}

export function buildTemperatureBars(
  entries: readonly { city: CoordinatePreset; data: ForecastPayload | null }[],
  days: AnalysisDays,
): TemperatureBarRow[] {
  return entries.map((entry) => {
    const summary = entry.data ? summarizeCity(entry.data, days) : null;
    return {
      city: entry.city.name,
      current: summary?.current ?? null,
      apparent: summary?.apparent ?? null,
      min: summary?.min ?? null,
      max: summary?.max ?? null,
      color: cityColor(entry.city.name),
    };
  });
}

export interface PrecipitationBarRow {
  city: string;
  total: number | null;
  wetDays: number;
  color: string;
}

export function buildPrecipitationBars(
  entries: readonly { city: CoordinatePreset; data: ForecastPayload | null }[],
  days: AnalysisDays,
): PrecipitationBarRow[] {
  return entries.map((entry) => {
    const summary = entry.data ? summarizeCity(entry.data, days) : null;
    return {
      city: entry.city.name,
      total: summary?.precipitationTotal ?? null,
      wetDays: summary?.wetDays ?? 0,
      color: cityColor(entry.city.name),
    };
  });
}

/** Température minimale et maximale observées parmi les villes disponibles. */
export function temperatureExtent(
  entries: readonly { city: CoordinatePreset; data: ForecastPayload | null }[],
  days: AnalysisDays,
): { min: number | null; max: number | null } {
  const values: number[] = [];
  for (const entry of entries) {
    if (!entry.data) continue;
    const summary = summarizeCity(entry.data, days);
    if (isFiniteNumber(summary.min)) values.push(summary.min);
    if (isFiniteNumber(summary.max)) values.push(summary.max);
  }
  return {
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
  };
}
