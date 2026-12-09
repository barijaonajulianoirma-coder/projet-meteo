import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForecastPayload } from '../../shared/types.js';
import { errorMessage, getWeather } from '../api.js';
import { COORDINATE_PRESETS, type CoordinatePreset } from '../coordinates.js';
import { usePreferences } from '../preferences.js';
import { REFRESH_EVENT, STATUS_EVENT, type WeatherStatusDetail } from './useWeather.js';

const CITIES = COORDINATE_PRESETS;

export interface CityForecastEntry {
  city: CoordinatePreset;
  data: ForecastPayload | null;
  error: string | null;
  loading: boolean;
  /** Données conservées après un échec d'actualisation. */
  stale: boolean;
}

export interface UseCityComparisonResult {
  entries: CityForecastEntry[];
  loading: boolean;
  refresh: () => void;
}

function initialEntries(): CityForecastEntry[] {
  return CITIES.map((city) => ({
    city,
    data: null,
    error: null,
    loading: true,
    stale: false,
  }));
}

function emitStatus(detail: WeatherStatusDetail): void {
  window.dispatchEvent(new CustomEvent<WeatherStatusDetail>(STATUS_EVENT, { detail }));
}

/**
 * Charge les six villes en parallèle via l'API existante. Une ville en erreur
 * n'annule pas les autres : son absence est exposée séparément au lieu d'être
 * remplacée par une valeur inventée.
 */
export function useCityComparison(): UseCityComparisonResult {
  const { refreshMinutes } = usePreferences();
  const [entries, setEntries] = useState<CityForecastEntry[]>(initialEntries);
  const [loading, setLoading] = useState(true);
  const entriesRef = useRef(entries);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async (mode: 'initial' | 'refresh') => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    setLoading(true);
    const started = entriesRef.current.map((entry) => ({
      ...entry,
      loading: mode === 'initial' || entry.data === null,
      error: null,
    }));
    entriesRef.current = started;
    setEntries(started);

    const results = await Promise.all(
      CITIES.map(async (city): Promise<CityForecastEntry> => {
        try {
          const data = await getWeather(
            { latitude: city.latitude, longitude: city.longitude },
            controller.signal,
          );
          return { city, data, error: null, loading: false, stale: false };
        } catch (error) {
          if (controller.signal.aborted) throw error;
          return {
            city,
            data: null,
            error: errorMessage(error),
            loading: false,
            stale: false,
          };
        }
      }),
    ).catch((error: unknown) => {
      if (controller.signal.aborted) return null;
      throw error;
    });

    if (!results || controller.signal.aborted || requestIdRef.current !== requestId) return;

    const previous = entriesRef.current;
    const next = results.map((result) => {
      const old = previous.find((entry) => entry.city.name === result.city.name);
      if (result.error && old?.data) {
        return { ...old, error: result.error, loading: false, stale: true };
      }
      return result;
    });
    entriesRef.current = next;
    setEntries(next);

    const successful = next.filter((entry) => entry.data);
    if (successful.length > 0) {
      const latest = successful.reduce((best, entry) =>
        Date.parse(entry.data!.fetchedAt) > Date.parse(best.data!.fetchedAt) ? entry : best,
      );
      emitStatus({
        fetchedAt: latest.data!.fetchedAt,
        utcOffsetSeconds: latest.data!.utcOffsetSeconds,
        stale: successful.every((entry) => entry.stale),
        error: successful.length < next.length ? `${next.length - successful.length} ville(s) indisponible(s)` : null,
      });
    }

    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load('initial'));

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load('refresh');
    }, refreshMinutes * 60_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void load('refresh');
    };
    const onManualRefresh = () => void load('refresh');
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener(REFRESH_EVENT, onManualRefresh);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener(REFRESH_EVENT, onManualRefresh);
      controllerRef.current?.abort();
    };
  }, [load, refreshMinutes]);

  const refresh = useCallback(() => {
    void load('refresh');
  }, [load]);

  return { entries, loading, refresh };
}
