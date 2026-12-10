import type { AnalysisPayload, ApiErrorBody, ForecastPayload, HistoryPayload } from '../shared/types.js';
import { ApiRequestError } from './lib/apiError.js';
import { STATIC_DATA } from './lib/dataMode.js';

const JSON_HEADERS = { accept: 'application/json' };

export { ApiRequestError };

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { headers: JSON_HEADERS, signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiRequestError('Le serveur est injoignable. Vérifiez que l’API est démarrée.', 0);
  }

  if (!response.ok) {
    let body: ApiErrorBody | null;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = null;
    }
    throw new ApiRequestError(
      body?.error ?? `Erreur HTTP ${response.status}`,
      response.status,
      body?.reason,
    );
  }

  return (await response.json()) as T;
}

export async function getWeather(
  coordinates: { latitude: number; longitude: number },
  signal?: AbortSignal,
): Promise<ForecastPayload> {
  if (STATIC_DATA) {
    const { getWeatherStatic } = await import('./lib/staticApi.js');
    return getWeatherStatic(coordinates, signal);
  }

  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
  });
  return request<ForecastPayload>(`/api/weather?${params.toString()}`, signal);
}

export async function getHistory(
  coordinates: { latitude: number; longitude: number },
  startDate: string,
  endDate: string,
  signal?: AbortSignal,
): Promise<HistoryPayload> {
  if (STATIC_DATA) {
    const { getHistoryStatic } = await import('./lib/staticApi.js');
    return getHistoryStatic(coordinates, startDate, endDate, signal);
  }

  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    start_date: startDate,
    end_date: endDate,
  });
  return request<HistoryPayload>(`/api/history?${params.toString()}`, signal);
}

export async function getAnalysis(
  coordinates: { latitude: number; longitude: number },
  startDate: string,
  endDate: string,
  signal?: AbortSignal,
): Promise<AnalysisPayload> {
  if (STATIC_DATA) {
    const { getAnalysisStatic } = await import('./lib/staticApi.js');
    return getAnalysisStatic(coordinates, startDate, endDate, signal);
  }

  const params = new URLSearchParams({
    latitude: String(coordinates.latitude),
    longitude: String(coordinates.longitude),
    start_date: startDate,
    end_date: endDate,
  });
  return request<AnalysisPayload>(`/api/analysis?${params.toString()}`, signal);
}

export interface AuthStatus {
  required: boolean;
  authenticated: boolean;
  username: string | null;
}

export async function getAuthStatus(signal?: AbortSignal): Promise<AuthStatus> {
  // Site statique : pas de serveur, donc pas d'authentification à vérifier.
  if (STATIC_DATA) return { required: false, authenticated: true, username: null };

  const response = await fetch('/api/auth/status', { headers: JSON_HEADERS, signal });
  if (!response.ok) {
    // Serveur sans authentification : comportement historique, accès libre.
    if (response.status === 404) return { required: false, authenticated: true, username: null };
    throw new ApiRequestError(`Erreur HTTP ${response.status}`, response.status);
  }
  return (await response.json()) as AuthStatus;
}

export async function login(username: string, password: string): Promise<AuthStatus> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { ...JSON_HEADERS, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    let body: ApiErrorBody | null;
    try {
      body = (await response.json()) as ApiErrorBody;
    } catch {
      body = null;
    }
    throw new ApiRequestError(
      body?.error ?? 'Connexion refusée',
      response.status,
      body?.reason,
    );
  }
  return (await response.json()) as AuthStatus;
}

export async function logout(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', headers: JSON_HEADERS });
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.reason ? `${error.message} — ${error.reason}` : error.message;
  }
  if (error instanceof Error) return error.message;
  return 'Erreur inconnue';
}
