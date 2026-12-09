import { describe, expect, it } from 'vitest';
import type { DailyPoint, ForecastPayload, HourlyPoint } from '../shared/types.js';
import {
  assistantAnswer,
  buildInsights,
  buildWeatherSignals,
  detectTemperatureAnomalies,
  summarizeRain,
  temperatureTrend,
} from '../src/lib/climateInsights.js';

function day(date: string, mean: number, min: number, max: number, rain: number | null): DailyPoint {
  return {
    date,
    temperatureMean: mean,
    temperatureMin: min,
    temperatureMax: max,
    precipitationSum: rain,
  };
}

function hour(time: string, temperature: number | null): HourlyPoint {
  return {
    time,
    temperature,
    humidity: 70,
    precipitationProbability: 10,
    precipitation: 0,
    windSpeed: 10,
  };
}

function payload(daily: DailyPoint[], hourly: HourlyPoint[]): ForecastPayload {
  return {
    kind: 'forecast',
    latitude: -18.8792,
    longitude: 47.5079,
    timezone: 'Indian/Antananarivo',
    timezoneAbbreviation: 'EAT',
    utcOffsetSeconds: 10800,
    units: {
      current: { temperature_2m: '°C' },
      hourly: { temperature_2m: '°C', relative_humidity_2m: '%', precipitation: 'mm', wind_speed_10m: 'km/h' },
      daily: { temperature_2m_max: '°C', temperature_2m_min: '°C', precipitation_sum: 'mm' },
    },
    current: null,
    hourly,
    daily,
    fetchedAt: '2026-11-10T09:00:00.000Z',
    source: { name: 'test', url: 'https://example.test', licence: 'CC BY 4.0', attribution: 'test' },
  };
}

const warmDays = [
  day('2026-11-10', 22, 17, 28, 0),
  day('2026-11-11', 23, 18, 29, 3),
  day('2026-11-12', 24, 18, 30, 0),
  day('2026-11-13', 25, 19, 31, 0),
];

describe('tendance thermique', () => {
  it('calcule une pente de régression en °C par jour', () => {
    expect(temperatureTrend(warmDays)).toBeCloseTo(1, 5);
  });

  it('retourne null sans deux points complets', () => {
    expect(temperatureTrend([day('2026-11-10', 22, 17, 28, 0)])).toBeNull();
    expect(
      temperatureTrend([
        day('2026-11-10', 22, 17, 28, 0),
        { date: '2026-11-11', temperatureMean: null, temperatureMin: 18, temperatureMax: 29, precipitationSum: 0 },
      ]),
    ).toBeNull();
  });
});

describe('bilan pluvieux', () => {
  it('cumule, compte les jours humides et repère le maximum', () => {
    const daily = [...warmDays, day('2026-11-14', 24, 18, 30, 12)];
    const summary = summarizeRain(daily);
    expect(summary.total).toBe(15);
    expect(summary.wetDays).toBe(2);
    expect(summary.heaviest?.date).toBe('2026-11-14');
    expect(summary.complete).toBe(true);
  });

  it('signale un cumul incomplet', () => {
    const summary = summarizeRain([...warmDays, day('2026-11-14', 24, 18, 30, null)]);
    expect(summary.total).toBeNull();
    expect(summary.complete).toBe(false);
  });
});

describe('anomalies horaires', () => {
  it('détecte une heure au-delà de deux écarts-types', () => {
    const hours = [
      hour('2026-11-10T00:00', 22),
      hour('2026-11-10T01:00', 22.1),
      hour('2026-11-10T02:00', 22.2),
      hour('2026-11-10T03:00', 22.3),
      hour('2026-11-10T04:00', 22.4),
      hour('2026-11-10T05:00', 40),
    ];
    const anomalies = detectTemperatureAnomalies(hours);
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]?.temperature).toBe(40);
  });

  it('ne renvoie rien sur une série trop courte ou constante', () => {
    expect(detectTemperatureAnomalies([hour('2026-11-10T00:00', 20)])).toEqual([]);
    expect(
      detectTemperatureAnomalies(
        Array.from({ length: 8 }, (_, index) => hour(`2026-11-10T0${index}:00`, 20)),
      ),
    ).toEqual([]);
  });
});

describe('signaux analytiques', () => {
  it('relève une pluie forte et un vent soutenu', () => {
    const data = payload(
      [day('2026-11-10', 24, 18, 30, 25)],
      [{ ...hour('2026-11-10T12:00', 24), windSpeed: 42, precipitationProbability: 90 }],
    );
    const signals = buildWeatherSignals(data);
    expect(signals.map((signal) => signal.id)).toContain('heavy-rain');
    expect(signals.map((signal) => signal.id)).toContain('strong-wind');
  });

  it('retourne un signal neutre quand aucun seuil n’est atteint', () => {
    const data = payload([...warmDays], warmDays.map((_, index) => hour(`2026-11-10T0${index}:00`, 22)));
    const signals = buildWeatherSignals(data);
    expect(signals).toHaveLength(1);
    expect(signals[0]?.id).toBe('calm');
  });
});

describe('synthèses et assistant', () => {
  it('produit quatre cartes d’analyse', () => {
    expect(buildInsights(payload(warmDays, warmDays.map((_, index) => hour(`2026-11-10T0${index}:00`, 22))))).toHaveLength(4);
  });

  it('répond avec les valeurs réellement calculées', () => {
    const data = payload(warmDays, warmDays.map((_, index) => hour(`2026-11-10T0${index}:00`, 22)));
    expect(assistantAnswer('rain', data)).toContain('3 mm');
    expect(assistantAnswer('trend', data)).toContain('hausse');
    expect(assistantAnswer('summary', data)).toContain('22');
    expect(assistantAnswer('agronomy', data)).toContain('Cumul faible');
  });
});
