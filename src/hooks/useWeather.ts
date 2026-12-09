import { useCallback, useEffect, useRef, useState } from 'react';
import type { ForecastPayload } from '../../shared/types.js';
import { errorMessage, getWeather } from '../api.js';
import type { Coordinates } from '../coordinates.js';
import { usePreferences } from '../preferences.js';

/** Cadence par défaut, utilisée lorsque les préférences ne sont pas disponibles. */
export const AUTO_REFRESH_MS = 15 * 60 * 1000;

/** Événement écouté par le bouton d'actualisation global de l'en-tête. */
export const REFRESH_EVENT = 'meteo:refresh';
/** Événement émis à chaque tentative, pour l'indicateur « dernière mise à jour ». */
export const STATUS_EVENT = 'meteo:status';

export interface WeatherStatusDetail {
  fetchedAt: string | null;
  utcOffsetSeconds: number | null;
  stale: boolean;
  error: string | null;
}

export interface WeatherState {
  data: ForecastPayload | null;
  loading: boolean;
  error: string | null;
  /** true lorsque des données plus anciennes sont conservées après un échec. */
  stale: boolean;
}

export interface UseWeatherResult {
  state: WeatherState;
  refresh: () => void;
}

function emitStatus(detail: WeatherStatusDetail): void {
  window.dispatchEvent(new CustomEvent<WeatherStatusDetail>(STATUS_EVENT, { detail }));
}

export function useWeather(coordinates: Coordinates): UseWeatherResult {
  const { refreshMinutes } = usePreferences();
  const [state, setState] = useState<WeatherState>({
    data: null,
    loading: true,
    error: null,
    stale: false,
  });
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const dataRef = useRef<ForecastPayload | null>(null);

  const load = useCallback(
    async (mode: 'initial' | 'refresh') => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;

      setState((previous) => ({
        ...previous,
        loading: mode === 'initial' || previous.data === null,
        error: null,
      }));

      try {
        const data = await getWeather(
          { latitude: coordinates.latitude, longitude: coordinates.longitude },
          controller.signal,
        );
        if (requestIdRef.current !== requestId) return;
        dataRef.current = data;
        setState({ data, loading: false, error: null, stale: false });
        emitStatus({
          fetchedAt: data.fetchedAt,
          utcOffsetSeconds: data.utcOffsetSeconds,
          stale: false,
          error: null,
        });
      } catch (error) {
        if (controller.signal.aborted || requestIdRef.current !== requestId) return;
        const message = errorMessage(error);
        const previousData = dataRef.current;
        setState((previous) => ({
          data: previous.data,
          loading: false,
          error: message,
          stale: previous.data !== null,
        }));
        emitStatus({
          fetchedAt: previousData?.fetchedAt ?? null,
          utcOffsetSeconds: previousData?.utcOffsetSeconds ?? null,
          stale: previousData !== null,
          error: message,
        });
      }
    },
    [coordinates.latitude, coordinates.longitude],
  );

  useEffect(() => {
    // Différer le premier chargement d'un microtask : l'effet ne doit pas
    // déclencher de mise à jour d'état synchrones.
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

  return { state, refresh };
}
