import { describe, expect, it } from 'vitest';
import type { DailyPoint, HourlyPoint } from '../shared/types.js';
import {
  buildAgronomyStudy,
  buildSprayWindows,
  dailyGdd,
  findCrop,
  frostLevel,
  isFungalHour,
  isFavourableSprayHour,
} from '../src/lib/agronomy.js';

function day(overrides: Partial<DailyPoint> = {}): DailyPoint {
  return {
    date: '2026-11-10',
    temperatureMean: 20,
    temperatureMax: 26,
    temperatureMin: 14,
    precipitationSum: 0,
    ...overrides,
  };
}

function hour(overrides: Partial<HourlyPoint> = {}): HourlyPoint {
  return {
    time: '2026-11-10T08:00',
    temperature: 18,
    humidity: 60,
    precipitationProbability: 0,
    precipitation: 0,
    windSpeed: 8,
    ...overrides,
  };
}

function shift(time: string, hours: number): string {
  const [datePart = '', timePart = '00:00'] = time.split('T');
  const [year = 0, month = 1, day = 1] = datePart.split('-').map(Number);
  const [hour = 0, minute = 0] = timePart.split(':').map(Number);
  const timestamp = Date.UTC(year, month - 1, day, hour + hours, minute);
  return new Date(timestamp).toISOString().slice(0, 16);
}

describe('degrés-jours de croissance', () => {
  it('utilise la moyenne journalière et la température de base', () => {
    expect(dailyGdd(day({ temperatureMean: 22 }), 10)).toBe(12);
  });

  it('replie sur (min + max) / 2 quand la moyenne manque', () => {
    expect(dailyGdd(day({ temperatureMean: null, temperatureMin: 8, temperatureMax: 20 }), 10)).toBe(4);
  });

  it('ne descend jamais sous zéro', () => {
    expect(dailyGdd(day({ temperatureMean: 6 }), 10)).toBe(0);
  });

  it('renvoie null sans aucune température', () => {
    expect(
      dailyGdd(day({ temperatureMean: null, temperatureMin: null, temperatureMax: null }), 10),
    ).toBeNull();
  });
});

describe('risque de gel', () => {
  it('classe gel, risque et absence', () => {
    expect(frostLevel(-1)).toBe('gel');
    expect(frostLevel(0)).toBe('gel');
    expect(frostLevel(1.5)).toBe('risque');
    expect(frostLevel(4)).toBe('aucun');
    expect(frostLevel(null)).toBe('aucun');
  });
});

describe('conditions horaires', () => {
  it('détecte les heures favorables aux maladies fongiques', () => {
    expect(isFungalHour(hour({ humidity: 92, temperature: 18 }))).toBe(true);
    expect(isFungalHour(hour({ humidity: 92, temperature: 2 }))).toBe(false);
    expect(isFungalHour(hour({ humidity: 80, temperature: 18 }))).toBe(false);
  });

  it('détecte les heures de pulvérisation', () => {
    expect(isFavourableSprayHour(hour())).toBe(true);
    expect(isFavourableSprayHour(hour({ windSpeed: 20 }))).toBe(false);
    expect(isFavourableSprayHour(hour({ precipitation: 0.2 }))).toBe(false);
    expect(isFavourableSprayHour(hour({ humidity: 95 }))).toBe(false);
    expect(isFavourableSprayHour(hour({ windSpeed: null }))).toBe(false);
  });
});

describe('créneaux de traitement', () => {
  it('regroupe les heures favorables contiguës', () => {
    const hours = [hour(), hour({ time: shift('2026-11-10T08:00', 1) })];
    const windows = buildSprayWindows(hours);
    expect(windows).toHaveLength(1);
    expect(windows[0]?.hours).toBe(2);
    expect(windows[0]?.averageWind).toBe(8);
  });

  it('coupe un créneau sur une heure défavorable', () => {
    const hours = [
      hour(),
      hour({ time: shift('2026-11-10T08:00', 1), windSpeed: 25 }),
      hour({ time: shift('2026-11-10T08:00', 2) }),
    ];
    const windows = buildSprayWindows(hours);
    expect(windows).toHaveLength(2);
    expect(windows.map((window) => window.hours)).toEqual([1, 1]);
  });

  it('coupe un créneau sur une heure manquante', () => {
    const hours = [hour(), hour({ time: shift('2026-11-10T08:00', 3) })];
    expect(buildSprayWindows(hours)).toHaveLength(2);
  });

  it('ignore un créneau interrompu par une heure incomplète', () => {
    const hours = [hour(), hour({ time: shift('2026-11-10T08:00', 1), windSpeed: null })];
    expect(buildSprayWindows(hours)).toHaveLength(1);
  });
});

describe('étude agronomique complète', () => {
  const crop = findCrop('mais');

  it('agrège les cumuls, jours secs, gels et extrema', () => {
    const study = buildAgronomyStudy(
      [
        day({ date: '2026-11-10', temperatureMean: 22, temperatureMin: 12, precipitationSum: 0 }),
        day({ date: '2026-11-11', temperatureMean: 18, temperatureMin: -1, precipitationSum: 6 }),
        day({ date: '2026-11-12', temperatureMean: 15, temperatureMin: 1, precipitationSum: 0.4 }),
      ],
      [hour()],
      crop,
      { now: '2026-11-10T08:00' },
    );

    expect(study.gddTotal).toBeCloseTo(12 + 8 + 5, 5);
    expect(study.precipitationTotal).toBeCloseTo(6.4, 5);
    expect(study.dryDays).toBe(2);
    expect(study.frostDays).toBe(1);
    expect(study.riskDays).toBe(1);
    expect(study.firstFrostDate).toBe('2026-11-11');
    expect(study.hottestDay).toEqual({ date: '2026-11-10', temperatureMax: 26 });
  });

  it('limite les créneaux à la fenêtre à venir', () => {
    const study = buildAgronomyStudy(
      [day()],
      [hour(), hour({ time: shift('2026-11-10T08:00', 1) })],
      crop,
      { now: '2026-11-10T08:00', windowHours: 1 },
    );

    expect(study.favourableHours).toBe(1);
    expect(study.sprayWindows).toHaveLength(1);
    expect(study.sprayWindows[0]?.hours).toBe(1);
  });

  it('retombe sur le maïs pour une culture inconnue', () => {
    expect(findCrop('inconnue').id).toBe('mais');
  });
});
