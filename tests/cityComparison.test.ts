import { describe, expect, it } from 'vitest';
import type { DailyPoint, ForecastPayload, HourlyPoint } from '../shared/types.js';
import type { CoordinatePreset } from '../src/coordinates.js';
import {
  buildPrecipitationBars,
  buildTemperatureBars,
  buildTemperatureSeries,
  cityColor,
  periodHours,
  summarizeCity,
  sumComplete,
  temperatureExtent,
} from '../src/lib/cityComparison.js';

function day(date: string, min: number | null, max: number | null, rain: number | null): DailyPoint {
  return {
    date,
    temperatureMean: min !== null && max !== null ? (min + max) / 2 : null,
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

function payload(options: {
  daily?: DailyPoint[];
  hourly?: HourlyPoint[];
  current?: Partial<NonNullable<ForecastPayload['current']>> | null;
  fetchedAt?: string;
}): ForecastPayload {
  const daily = options.daily ?? [
    day('2026-12-09', 18, 28, 0),
    day('2026-12-10', 19, 29, 4),
    day('2026-12-11', 17, 27, 0),
  ];
  const hourly =
    options.hourly ??
    Array.from({ length: 72 }, (_, index) =>
      hour(`2026-12-${String(9 + Math.floor(index / 24)).padStart(2, '0')}T${String(index % 24).padStart(2, '0')}:00`, 20 + (index % 12)),
    );

  return {
    kind: 'forecast',
    latitude: -18.8792,
    longitude: 47.5079,
    timezone: 'Indian/Antananarivo',
    timezoneAbbreviation: 'EAT',
    utcOffsetSeconds: 10800,
    units: {
      current: {
        temperature_2m: '°C',
        apparent_temperature: '°C',
        relative_humidity_2m: '%',
        precipitation: 'mm',
        wind_speed_10m: 'km/h',
      },
      hourly: {
        temperature_2m: '°C',
        relative_humidity_2m: '%',
        precipitation: 'mm',
        wind_speed_10m: 'km/h',
      },
      daily: {
        temperature_2m_max: '°C',
        temperature_2m_min: '°C',
        precipitation_sum: 'mm',
      },
    },
    current:
      options.current === null
        ? null
        : {
            time: '2026-12-09T12:00',
            intervalSeconds: 900,
            temperature: 24.5,
            apparentTemperature: 26,
            humidity: 72,
            precipitation: 0.2,
            weatherCode: 1,
            windSpeed: 12,
            ...options.current,
          },
    hourly,
    daily,
    fetchedAt: options.fetchedAt ?? '2026-12-09T09:00:00.000Z',
    source: {
      name: 'test',
      url: 'https://example.test',
      licence: 'CC BY 4.0',
      attribution: 'test',
    },
  };
}

const antananarivo: CoordinatePreset = {
  name: 'Antananarivo',
  latitude: -18.8792,
  longitude: 47.5079,
  region: 'Analamanga',
};
const toamasina: CoordinatePreset = {
  name: 'Toamasina',
  latitude: -18.1492,
  longitude: 49.4023,
  region: 'Atsinanana',
};

describe('période et disponibilité', () => {
  it('limite les heures et les jours à la période choisie', () => {
    const data = payload({});
    expect(periodHours(data, 1)).toHaveLength(24);
    expect(periodHours(data, 3)).toHaveLength(72);
    expect(summarizeCity(data, 1).daysWithData).toBe(1);
    expect(summarizeCity(data, 3).daysWithData).toBe(3);
  });

  it('ne fabrique aucune valeur quand la période est absente', () => {
    const data = payload({
      daily: [day('2026-12-09', null, null, null)],
      hourly: [],
      current: null,
    });
    const summary = summarizeCity(data, 1);
    expect(summary.current).toBeNull();
    expect(summary.min).toBeNull();
    expect(summary.max).toBeNull();
    expect(summary.humidity).toBeNull();
    expect(summary.precipitationTotal).toBeNull();
    expect(summary.windSpeed).toBeNull();
    expect(summary.daysWithData).toBe(0);
    expect(summary.hoursWithData).toBe(0);
  });

  it('refuse un cumul de précipitations partiel', () => {
    expect(sumComplete([0, 4, null])).toBeNull();
    expect(sumComplete([0, 4, 1])).toBe(5);
    expect(sumComplete([null, null])).toBeNull();
    expect(sumComplete([])).toBeNull();
  });
});

describe('synthèse par ville', () => {
  it('reprend les conditions actuelles et les extrêmes de la période', () => {
    const summary = summarizeCity(
      payload({
        current: { temperature: 31, apparentTemperature: 34, humidity: 65, windSpeed: 18 },
      }),
      3,
    );
    expect(summary.current).toBe(31);
    expect(summary.apparent).toBe(34);
    expect(summary.min).toBe(17);
    expect(summary.max).toBe(29);
    expect(summary.humidity).toBe(65);
    expect(summary.windSpeed).toBe(18);
    expect(summary.precipitationTotal).toBe(4);
    expect(summary.wetDays).toBe(1);
    expect(summary.hoursWithData).toBe(72);
  });

  it('additionne les précipitations uniquement si tous les jours sont renseignés', () => {
    const summary = summarizeCity(
      payload({
        daily: [day('2026-12-09', 18, 28, 2), day('2026-12-10', 19, 29, null)],
      }),
      3,
    );
    expect(summary.precipitationTotal).toBeNull();
    expect(summary.daysWithData).toBe(2);
  });
});

describe('séries comparatives', () => {
  it('aligne les villes sur un axe temporel commun et conserve les trous', () => {
    const series = buildTemperatureSeries(
      [
        {
          city: antananarivo,
          data: payload({
            hourly: [
              hour('2026-12-09T00:00', 20),
              hour('2026-12-09T01:00', null),
              hour('2026-12-09T02:00', 22),
            ],
            daily: [day('2026-12-09', 18, 28, 0)],
          }),
        },
        {
          city: toamasina,
          data: payload({
            hourly: [hour('2026-12-09T01:00', 27), hour('2026-12-09T02:00', 28)],
            daily: [day('2026-12-09', 24, 30, 2)],
          }),
        },
      ],
      1,
    );

    expect(series.series.map((item) => item.name)).toEqual(['Antananarivo', 'Toamasina']);
    expect(series.points).toHaveLength(3);
    expect(series.points[1]?.temperature_0).toBeNull();
    expect(series.points[1]?.temperature_1).toBe(27);
    expect(series.points[2]?.temperature_0).toBe(22);
  });

  it('ignore les villes sans données et calcule les cumuls comparatifs', () => {
    const entries = [
      { city: antananarivo, data: payload({}) },
      { city: toamasina, data: null },
    ];
    const series = buildTemperatureSeries(entries, 1);
    expect(series.series).toHaveLength(1);

    const bars = buildTemperatureBars(entries, 1);
    expect(bars).toHaveLength(2);
    expect(bars[1]?.current).toBeNull();

    const rain = buildPrecipitationBars(entries, 3);
    expect(rain[0]?.total).toBe(4);
    expect(rain[1]?.total).toBeNull();
  });

  it('calcule l’amplitude thermique des villes disponibles', () => {
    const extent = temperatureExtent(
      [
        { city: antananarivo, data: payload({}) },
        { city: toamasina, data: payload({ daily: [day('2026-12-09', 24, 32, 0)] }) },
        { city: toamasina, data: null },
      ],
      1,
    );
    expect(extent.min).toBe(18);
    expect(extent.max).toBe(32);
  });

  it('attribue une couleur stable et distincte aux six villes', () => {
    const names = ['Antananarivo', 'Toamasina', 'Fianarantsoa', 'Antsiranana', 'Toliara', 'Mahajanga'];
    const colors = names.map(cityColor);
    expect(colors.every((color) => /^#[0-9a-f]{6}$/i.test(color))).toBe(true);
    expect(new Set(colors).size).toBe(6);
    expect(cityColor('Antananarivo')).toBe(cityColor('Antananarivo'));
  });
});
