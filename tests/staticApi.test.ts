import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStaticCaches, getAnalysisStatic, getHistoryStatic, getWeatherStatic } from '../src/lib/staticApi.js';

/** Réponses brutes Open-Meteo, au format exact de l'API. */
function rawForecast() {
  return {
    latitude: -18.875,
    longitude: 47.5,
    timezone: 'Indian/Antananarivo',
    timezone_abbreviation: 'EAT',
    utc_offset_seconds: 10800,
    current_units: { temperature_2m: '°C', wind_speed_10m: 'km/h' },
    current: {
      time: '2026-12-10T12:00',
      interval: 900,
      temperature_2m: 24.5,
      relative_humidity_2m: 72,
      apparent_temperature: 25.2,
      precipitation: 0,
      weather_code: 1,
      wind_speed_10m: 12.3,
    },
    hourly_units: { temperature_2m: '°C' },
    hourly: {
      time: ['2026-12-10T00:00', '2026-12-10T01:00'],
      temperature_2m: [20.1, 19.8],
      relative_humidity_2m: [80, 82],
      precipitation_probability: [10, 15],
      precipitation: [0, 0],
      wind_speed_10m: [6, 5],
    },
    daily_units: { temperature_2m_mean: '°C', precipitation_sum: 'mm' },
    daily: {
      time: ['2026-12-10'],
      temperature_2m_mean: [22.3],
      temperature_2m_max: [27.4],
      temperature_2m_min: [17.9],
      precipitation_sum: [0],
    },
  };
}

function rawArchive() {
  return {
    latitude: -18.875,
    longitude: 47.5,
    timezone: 'Indian/Antananarivo',
    timezone_abbreviation: 'EAT',
    utc_offset_seconds: 10800,
    daily_units: {
      temperature_2m_mean: '°C',
      temperature_2m_max: '°C',
      temperature_2m_min: '°C',
      precipitation_sum: 'mm',
    },
    daily: {
      time: ['2000-01-01', '2000-01-02', '2000-01-03'],
      temperature_2m_mean: [22.1, 22.4, null],
      temperature_2m_max: [28.1, 28.4, null],
      temperature_2m_min: [17.1, 17.4, null],
      precipitation_sum: [0, 6.2, null],
    },
  };
}

function jsonResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as unknown as Response;
}

describe('mode statique — appels directs à Open-Meteo', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    clearStaticCaches();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalise les prévisions et met le résultat en cache', async () => {
    fetchMock.mockResolvedValue(jsonResponse(rawForecast()));

    const first = await getWeatherStatic({ latitude: -18.87921, longitude: 47.50793 });
    const second = await getWeatherStatic({ latitude: -18.8792, longitude: 47.5079 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(first).toBe(second);
    expect(first.kind).toBe('forecast');
    // Les coordonnées renvoyées sont celles du modèle amont, arrondies par lui.
    expect(first.latitude).toBe(-18.875);
    expect(first.current?.temperature).toBe(24.5);
    expect(first.hourly).toHaveLength(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('api.open-meteo.com/v1/forecast');
  });

  it('fusionne l’archive, signale les jours manquants et ne remplace jamais null par zéro', async () => {
    fetchMock.mockResolvedValue(jsonResponse(rawArchive()));

    const payload = await getHistoryStatic(
      { latitude: -18.8792, longitude: 47.5079 },
      '2000-01-01',
      '2000-01-03',
    );

    expect(payload.kind).toBe('history');
    expect(payload.model).toBe('era5');
    expect(payload.daily).toHaveLength(3);
    expect(payload.daily[2]?.temperatureMean).toBeNull();
    expect(payload.expectedDays).toBe(3);
    expect(payload.availableDays).toBe(2);
    expect(payload.missingDays).toEqual(['2000-01-03']);
    expect(payload.periods).toEqual([{ start: '2000-01-01', end: '2000-01-03', status: 'ok' }]);
  });

  it('calcule l’analyse dans le navigateur à partir de l’archive', async () => {
    fetchMock.mockResolvedValue(jsonResponse(rawArchive()));

    const payload = await getAnalysisStatic(
      { latitude: -18.8792, longitude: 47.5079 },
      '2000-01-01',
      '2000-01-03',
    );

    expect(payload.kind).toBe('analysis');
    expect(payload.dailyCount).toBe(3);
    expect(payload.descriptive.temperature.mean).toBeCloseTo((22.1 + 22.4) / 2);
    expect(payload.descriptive.temperature.missing).toBe(1);
    expect(payload.warnings.length).toBeGreaterThan(0);
  });
});
