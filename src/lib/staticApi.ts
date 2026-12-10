/**
 * Couche de données du mode statique (GitHub Pages).
 *
 * Les normalisations et le moteur d'analyse sont ceux du serveur : seule la
 * transport change. Chaque appel interroge Open-Meteo directement depuis le
 * navigateur, avec timeout, nouvelles tentatives et cache mémoire à TTL pour
 * éviter de solliciter inutilement l'API publique.
 */
import { computeAnalysis } from '../../shared/analysis.js';
import { diffInDays } from '../../shared/dates.js';
import { HISTORY_SOURCE } from '../../shared/sources.js';
import { findMissingDays, isPointEmpty, sortAndDedupeDaily } from '../../shared/stats.js';
import type {
  AnalysisPayload,
  DailyPoint,
  ForecastPayload,
  HistoryPayload,
  HistoryPeriod,
  UnitMap,
} from '../../shared/types.js';
import { roundCoordinates } from '../../server/lib/coordinates.js';
import {
  buildArchiveUrl,
  buildForecastUrl,
  buildHistoryPeriods,
  normalizeArchive,
  normalizeForecast,
  type ArchiveChunkResult,
} from '../../server/lib/openMeteo.js';
import { ApiRequestError } from './apiError.js';

const FORECAST_CACHE_TTL_MS = 15 * 60 * 1000;
const ARCHIVE_CACHE_TTL_MS = 60 * 60 * 1000;
const ANALYSIS_CACHE_TTL_MS = 60 * 60 * 1000;
const FORECAST_TIMEOUT_MS = 15_000;
const ARCHIVE_TIMEOUT_MS = 20_000;
const MAX_RETRIES = 2;
const ARCHIVE_CONCURRENCY = 3;
const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

/* ── Transport ──────────────────────────────────────────────────────── */

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(new DOMException('Requête annulée', 'AbortError'));
      },
      { once: true },
    );
  });
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function fetchJson<T>(
  url: string,
  options: { timeoutMs: number; signal?: AbortSignal },
): Promise<T> {
  let lastReason = 'Service météo indisponible ou réponse invalide.';

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (options.signal?.aborted) {
      throw new DOMException('Requête annulée', 'AbortError');
    }

    const timeout = AbortSignal.timeout(options.timeoutMs);
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;

    try {
      const response = await fetch(url, { headers: { accept: 'application/json' }, signal });

      if (!response.ok) {
        let reason: string | undefined;
        try {
          const body = (await response.json()) as { reason?: string; error?: string };
          reason = body.reason ?? body.error;
        } catch {
          reason = undefined;
        }
        lastReason = reason ?? `Erreur HTTP ${response.status}`;

        if (!RETRYABLE_STATUS.has(response.status)) {
          throw new ApiRequestError('Réponse de l’API météo inexploitable', response.status, reason);
        }
        if (attempt === MAX_RETRIES) break;
      } else {
        try {
          return (await response.json()) as T;
        } catch {
          throw new ApiRequestError(
            'Réponse de l’API météo inexploitable',
            502,
            'JSON invalide reçu de l’API',
          );
        }
      }
    } catch (error) {
      if (error instanceof ApiRequestError) throw error;
      if (options.signal?.aborted) throw error;
      lastReason = timeout.aborted
        ? `Délai de ${options.timeoutMs} ms dépassé`
        : 'Erreur réseau vers Open-Meteo';
    }

    if (attempt < MAX_RETRIES) {
      await sleep(Math.min(400 * 2 ** attempt, 5_000), options.signal);
    }
  }

  throw new ApiRequestError('Service météo momentanément indisponible', 503, lastReason);
}

/* ── Cache mémoire ──────────────────────────────────────────────────── */

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

function readCache<T>(store: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache<T>(store: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): T {
  store.set(key, { expiresAt: Date.now() + ttlMs, value });
  return value;
}

const forecastCache = new Map<string, CacheEntry<ForecastPayload>>();
const archiveCache = new Map<string, CacheEntry<ArchiveChunkResult>>();
const analysisCache = new Map<string, CacheEntry<AnalysisPayload>>();

/** Exposé pour les tests : vide les caches entre deux scénarios. */
export function clearStaticCaches(): void {
  forecastCache.clear();
  archiveCache.clear();
  analysisCache.clear();
}

/* ── Prévisions ─────────────────────────────────────────────────────── */

export async function getWeatherStatic(
  coordinates: { latitude: number; longitude: number },
  signal?: AbortSignal,
): Promise<ForecastPayload> {
  const point = roundCoordinates(coordinates.latitude, coordinates.longitude);
  const key = `${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}`;
  const cached = readCache(forecastCache, key);
  if (cached) return cached;

  const raw = await fetchJson<unknown>(buildForecastUrl(point.latitude, point.longitude), {
    timeoutMs: FORECAST_TIMEOUT_MS,
    signal,
  });
  return writeCache(forecastCache, key, normalizeForecast(raw), FORECAST_CACHE_TTL_MS);
}

/* ── Archive ERA5 ───────────────────────────────────────────────────── */

function errorMessageFor(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.reason ? `${error.message} — ${error.reason}` : error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Erreur inconnue pendant la collecte';
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await task(items[index]!);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function getHistoryStatic(
  coordinates: { latitude: number; longitude: number },
  startDate: string,
  endDate: string,
  signal?: AbortSignal,
): Promise<HistoryPayload> {
  const point = roundCoordinates(coordinates.latitude, coordinates.longitude);
  const periods = buildHistoryPeriods(startDate, endDate);
  const firstError: unknown[] = [];

  const results = await mapWithConcurrency(periods, ARCHIVE_CONCURRENCY, async (period) => {
    const key = `${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}:${period.start}:${period.end}`;
    const cached = readCache(archiveCache, key);
    if (cached) return { period, chunk: cached, error: null as Error | null };

    try {
      const raw = await fetchJson<unknown>(
        buildArchiveUrl(point.latitude, point.longitude, period.start, period.end),
        { timeoutMs: ARCHIVE_TIMEOUT_MS, signal },
      );
      const chunk = normalizeArchive(raw);
      writeCache(archiveCache, key, chunk, ARCHIVE_CACHE_TTL_MS);
      return { period, chunk, error: null as Error | null };
    } catch (error) {
      if (signal?.aborted || isAbort(error)) throw error;
      firstError.push(error);
      return { period, chunk: null, error: new Error(errorMessageFor(error)) };
    }
  });

  const statuses: HistoryPeriod[] = [];
  const byDate = new Map<string, DailyPoint>();
  const duplicateDates = new Set<string>();
  let timezone = 'UTC';
  let timezoneAbbreviation = 'UTC';
  let utcOffsetSeconds = 0;
  let units: UnitMap = {};
  let hasMeta = false;

  for (const result of results) {
    if (!result.chunk) {
      statuses.push({
        start: result.period.start,
        end: result.period.end,
        status: 'error',
        message: result.error?.message ?? 'Période indisponible',
      });
      continue;
    }

    if (!hasMeta) {
      timezone = result.chunk.timezone;
      timezoneAbbreviation = result.chunk.timezoneAbbreviation;
      utcOffsetSeconds = result.chunk.utcOffsetSeconds;
      units = result.chunk.units;
      hasMeta = true;
    }

    let nonEmpty = 0;
    for (const day of result.chunk.daily) {
      if (byDate.has(day.date)) duplicateDates.add(day.date);
      byDate.set(day.date, day);
      if (!isPointEmpty(day)) nonEmpty += 1;
    }

    statuses.push({
      start: result.period.start,
      end: result.period.end,
      status: nonEmpty === 0 ? 'empty' : 'ok',
    });
  }

  if (!hasMeta) {
    const failure = firstError[0];
    if (failure) throw failure;
    throw new ApiRequestError(
      'Aucune donnée d’archive disponible',
      502,
      'Toutes les périodes ont échoué',
    );
  }

  const daily = sortAndDedupeDaily([...byDate.values()]);
  const expectedDays = diffInDays(startDate, endDate) + 1;
  const missingDays = findMissingDays(daily, startDate, endDate);

  return {
    kind: 'history',
    latitude: point.latitude,
    longitude: point.longitude,
    timezone,
    timezoneAbbreviation,
    utcOffsetSeconds,
    units,
    model: 'era5',
    daily,
    expectedDays,
    availableDays: expectedDays - missingDays.length,
    missingDays,
    duplicateDays: [...duplicateDates].sort(),
    periods: statuses,
    fetchedAt: new Date().toISOString(),
    source: HISTORY_SOURCE,
  };
}

/* ── Analyse statistique (calcul dans le navigateur) ────────────────── */

export async function getAnalysisStatic(
  coordinates: { latitude: number; longitude: number },
  startDate: string,
  endDate: string,
  signal?: AbortSignal,
): Promise<AnalysisPayload> {
  const point = roundCoordinates(coordinates.latitude, coordinates.longitude);
  const key = `${point.latitude.toFixed(4)}:${point.longitude.toFixed(4)}:${startDate}:${endDate}`;
  const cached = readCache(analysisCache, key);
  if (cached) return cached;

  const history = await getHistoryStatic(point, startDate, endDate, signal);
  const computation = computeAnalysis(history.daily, history.units, {
    start: startDate,
    end: endDate,
  });

  const payload: AnalysisPayload = {
    kind: 'analysis',
    latitude: point.latitude,
    longitude: point.longitude,
    timezone: history.timezone,
    timezoneAbbreviation: history.timezoneAbbreviation,
    utcOffsetSeconds: history.utcOffsetSeconds,
    model: 'era5',
    fetchedAt: new Date().toISOString(),
    source: HISTORY_SOURCE,
    ...computation,
  };

  return writeCache(analysisCache, key, payload, ANALYSIS_CACHE_TTL_MS);
}

