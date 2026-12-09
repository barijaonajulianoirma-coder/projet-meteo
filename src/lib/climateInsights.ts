/**
 * Analyses descriptives calculées localement à partir des prévisions.
 * Aucun modèle d'IA n'est appelé : les réponses sont déterministes et
 * explicables, et aucune valeur n'est inventée si la donnée manque.
 */
import type { DailyPoint, ForecastPayload, HourlyPoint } from '../../shared/types.js';

export type SignalSeverity = 'info' | 'watch' | 'alert';

export interface WeatherSignal {
  id: string;
  title: string;
  detail: string;
  severity: SignalSeverity;
}

export interface Insight {
  id: string;
  title: string;
  body: string;
  tone: 'blue' | 'cyan' | 'violet' | 'amber';
}

export type AssistantTopic = 'summary' | 'trend' | 'rain' | 'anomalies' | 'agronomy';

export const HEAVY_RAIN_MM = 20;
export const STRONG_WIND_KMH = 35;
export const HEAT_C = 33;
export const COOL_C = 12;
export const DRY_DAY_MM = 1;
export const ANOMALY_SIGMA = 2;

function clean(values: readonly (number | null)[]): number[] {
  return values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
}

function mean(values: readonly number[]): number | null {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
}

function round(value: number, digits = 1): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function format(value: number, unit: string, digits = 1): string {
  return `${round(value, digits).toLocaleString('fr-FR')} ${unit}`;
}

/** Pente de régression linéaire des moyennes journalières, en °C par jour. */
export function temperatureTrend(daily: readonly DailyPoint[]): number | null {
  const points = daily
    .map((day, index) => ({ x: index, y: day.temperatureMean }))
    .filter((point): point is { x: number; y: number } => typeof point.y === 'number' && Number.isFinite(point.y));
  if (points.length < 2) return null;
  const meanX = points.reduce((total, point) => total + point.x, 0) / points.length;
  const meanY = points.reduce((total, point) => total + point.y, 0) / points.length;
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    numerator += (point.x - meanX) * (point.y - meanY);
    denominator += (point.x - meanX) ** 2;
  }
  if (denominator === 0) return null;
  return numerator / denominator;
}

/** Heures dont la température sort de moyenne ± 2 écarts-types. */
export function detectTemperatureAnomalies(hourly: readonly HourlyPoint[]): HourlyPoint[] {
  const values = clean(hourly.map((hour) => hour.temperature));
  if (values.length < 6) return [];
  const average = values.reduce((total, value) => total + value, 0) / values.length;
  const variance = values.reduce((total, value) => total + (value - average) ** 2, 0) / values.length;
  const deviation = Math.sqrt(variance);
  if (deviation === 0) return [];
  return hourly.filter((hour) => {
    if (typeof hour.temperature !== 'number' || !Number.isFinite(hour.temperature)) return false;
    return Math.abs(hour.temperature - average) > ANOMALY_SIGMA * deviation;
  });
}

export interface RainSummary {
  total: number | null;
  wetDays: number;
  heaviest: DailyPoint | null;
  complete: boolean;
}

export function summarizeRain(daily: readonly DailyPoint[]): RainSummary {
  const values = daily.map((day) => day.precipitationSum);
  const total = values.every((value) => typeof value === 'number')
    ? (clean(values).reduce((sum, value) => sum + value, 0) as number)
    : null;
  const wetDays = daily.filter(
    (day) => typeof day.precipitationSum === 'number' && day.precipitationSum >= DRY_DAY_MM,
  ).length;
  const heaviest = daily.reduce<DailyPoint | null>((best, day) => {
    if (typeof day.precipitationSum !== 'number') return best;
    if (!best || (best.precipitationSum ?? 0) < day.precipitationSum) return day;
    return best;
  }, null);
  return { total, wetDays, heaviest, complete: daily.length > 0 && total !== null };
}

/** Signaux analytiques internes — jamais présentés comme alertes officielles. */
export function buildWeatherSignals(data: ForecastPayload): WeatherSignal[] {
  const signals: WeatherSignal[] = [];
  const rain = summarizeRain(data.daily);
  const dailyTemps = clean(data.daily.map((day) => day.temperatureMax));
  const dailyMins = clean(data.daily.map((day) => day.temperatureMin));
  const winds = clean(data.hourly.map((hour) => hour.windSpeed));

  const heavyDay = data.daily.find(
    (day) => typeof day.precipitationSum === 'number' && day.precipitationSum >= HEAVY_RAIN_MM,
  );
  if (heavyDay) {
    signals.push({
      id: 'heavy-rain',
      title: 'Cumul pluvieux marqué',
      detail: `${format(heavyDay.precipitationSum ?? 0, 'mm')} prévus le ${heavyDay.date} : surveiller le ruissellement.`,
      severity: 'watch',
    });
  }

  if (winds.length) {
    const strongest = Math.max(...winds);
    if (strongest >= STRONG_WIND_KMH) {
      signals.push({
        id: 'strong-wind',
        title: 'Vent soutenu',
        detail: `Rafale horaire prévue jusqu’à ${format(strongest, 'km/h', 0)}.`,
        severity: 'watch',
      });
    }
  }

  if (dailyTemps.length) {
    const hottest = Math.max(...dailyTemps);
    if (hottest >= HEAT_C) {
      signals.push({
        id: 'heat',
        title: 'Chaleur notable',
        detail: `Maximum journalier prévu à ${format(hottest, '°C')}.`,
        severity: 'watch',
      });
    }
  }

  if (dailyMins.length) {
    const coolest = Math.min(...dailyMins);
    if (coolest <= COOL_C) {
      signals.push({
        id: 'cool',
        title: 'Nuits fraîches',
        detail: `Minimum journalier prévu à ${format(coolest, '°C')} : risque pour les cultures sensibles.`,
        severity: 'info',
      });
    }
  }

  // Séquence sèche : au moins 5 jours consécutifs sous 1 mm.
  let streak = 0;
  let bestStreak = 0;
  for (const day of data.daily) {
    if (typeof day.precipitationSum === 'number' && day.precipitationSum < DRY_DAY_MM) {
      streak += 1;
      bestStreak = Math.max(bestStreak, streak);
    } else {
      streak = 0;
    }
  }
  if (bestStreak >= 5) {
    signals.push({
      id: 'dry-spell',
      title: 'Séquence sèche',
      detail: `${bestStreak} jours consécutifs sous ${DRY_DAY_MM} mm dans la prévision.`,
      severity: 'info',
    });
  }

  if (signals.length === 0) {
    signals.push({
      id: 'calm',
      title: 'Aucun seuil d’attention atteint',
      detail: `Pluie cumulée ${format(rain.total ?? 0, 'mm')} sur ${data.daily.length} jours ; vent et températures sous les seuils de veille.`,
      severity: 'info',
    });
  }

  return signals;
}

export function buildInsights(data: ForecastPayload): Insight[] {
  const trend = temperatureTrend(data.daily);
  const rain = summarizeRain(data.daily);
  const anomalies = detectTemperatureAnomalies(data.hourly);
  const means = clean(data.daily.map((day) => day.temperatureMean));
  const mins = clean(data.daily.map((day) => day.temperatureMin));
  const maxs = clean(data.daily.map((day) => day.temperatureMax));
  const signals = buildWeatherSignals(data);

  const tempRange =
    mins.length && maxs.length
      ? `Les minima vont de ${format(Math.min(...mins), '°C')} à ${format(Math.max(...mins), '°C')}, les maxima de ${format(Math.min(...maxs), '°C')} à ${format(Math.max(...maxs), '°C')}.`
      : 'Températures journalières incomplètes dans la réponse.';

  const trendText =
    trend === null
      ? 'Pas assez de jours complets pour estimer une pente.'
      : Math.abs(trend) < 0.08
        ? 'Températures stables sur la période.'
        : `Tendance ${trend > 0 ? 'à la hausse' : 'à la baisse'} d’environ ${format(Math.abs(trend), '°C/jour', 2)}.`;

  return [
    {
      id: 'synopsis',
      title: 'Synthèse des conditions',
      body: `${format(means.length ? Math.min(...means) : 0, '°C')} à ${format(maxs.length ? Math.max(...maxs) : 0, '°C')} en moyenne. ${tempRange}`,
      tone: 'blue',
    },
    {
      id: 'trend',
      title: 'Tendance thermique',
      body: trendText,
      tone: 'amber',
    },
    {
      id: 'rain',
      title: 'Bilan pluvieux',
      body: rain.complete
        ? `${format(rain.total ?? 0, 'mm')} cumulés, ${rain.wetDays} jour(s) ≥ ${DRY_DAY_MM} mm${rain.heaviest && (rain.heaviest.precipitationSum ?? 0) > 0 ? `, maximum le ${rain.heaviest.date} (${format(rain.heaviest.precipitationSum ?? 0, 'mm')}).` : '.'}`
        : 'Cumul incomplet : certains jours n’exposent pas de précipitation.',
      tone: 'cyan',
    },
    {
      id: 'signals',
      title: 'Vigilance analytique',
      body: `${signals[0]?.title ?? 'Aucun signal'} — ${signals[0]?.detail ?? ''}${anomalies.length ? ` ${anomalies.length} heure(s) de température atypique détectée(s).` : ''}`,
      tone: 'violet',
    },
  ];
}

/** Réponse de l'assistant : statistiques descriptives, pas de génération IA. */
export function assistantAnswer(topic: AssistantTopic, data: ForecastPayload): string {
  const trend = temperatureTrend(data.daily);
  const rain = summarizeRain(data.daily);
  const anomalies = detectTemperatureAnomalies(data.hourly);
  const signals = buildWeatherSignals(data);
  const winds = clean(data.hourly.map((hour) => hour.windSpeed));
  const humidity = clean(data.hourly.map((hour) => hour.humidity));
  const tempMean = mean(clean(data.hourly.map((hour) => hour.temperature)));

  switch (topic) {
    case 'summary':
      return `Sur ${data.daily.length} jours, la température horaire moyenne est de ${tempMean === null ? '—' : format(tempMean, '°C')}, avec un vent moyen de ${winds.length ? format(mean(winds) ?? 0, 'km/h') : '—'} et une humidité moyenne de ${humidity.length ? format(mean(humidity) ?? 0, '%', 0) : '—'}. Le cumul pluvieux ${rain.complete ? `atteint ${format(rain.total ?? 0, 'mm')}` : 'est partiel'}.`;
    case 'trend':
      return trend === null
        ? 'La série journalière est trop incomplète pour calculer une tendance.'
        : Math.abs(trend) < 0.08
          ? 'La régression sur les moyennes journalières ne montre pas d’évolution significative : la période est stable.'
          : `La régression sur les moyennes journalières indique une ${trend > 0 ? 'hausse' : 'baisse'} de ${format(Math.abs(trend), '°C par jour', 2)}, soit ${format(Math.abs(trend) * 7, '°C', 1)} sur sept jours.`;
    case 'rain':
      return rain.complete
        ? `Cumul prévu : ${format(rain.total ?? 0, 'mm')} sur ${data.daily.length} jours, dont ${rain.wetDays} jour(s) avec au moins ${DRY_DAY_MM} mm.${rain.heaviest && (rain.heaviest.precipitationSum ?? 0) > 0 ? ` Jour le plus arrosé : ${rain.heaviest.date} avec ${format(rain.heaviest.precipitationSum ?? 0, 'mm')}.` : ''}`
        : 'Le cumul ne peut pas être calculé : une ou plusieurs journées n’ont pas de précipitation renseignée.';
    case 'anomalies':
      return anomalies.length === 0
        ? `Aucune heure ne dépasse moyenne ± ${ANOMALY_SIGMA} écarts-types sur la période chargée.`
        : `${anomalies.length} heure(s) sortent de moyenne ± ${ANOMALY_SIGMA} écarts-types : ${anomalies
            .slice(0, 3)
            .map((hour) => `${hour.time.replace('T', ' ')} (${format(hour.temperature ?? 0, '°C')})`)
            .join(', ')}.`;
    case 'agronomy': {
      const frost = clean(data.daily.map((day) => day.temperatureMin)).some((value) => value <= 2);
      const rainTotal = rain.complete ? rain.total ?? 0 : null;
      return `${frost ? 'Risque de gel détecté sur au moins une nuit.' : 'Aucun risque de gel sous 2 °C dans la prévision.'} ${
        rainTotal === null
          ? 'Le cumul pluvieux est incomplet.'
          : rainTotal < 5
            ? `Cumul faible (${format(rainTotal, 'mm')}) : prévoir l’irrigation.`
            : `Cumul de ${format(rainTotal, 'mm')} : surveiller les maladies fongiques si l’humidité reste élevée.`
      } Signal prioritaire : ${signals[0]?.title ?? 'aucun'}.`;
    }
    default:
      return '';
  }
}
