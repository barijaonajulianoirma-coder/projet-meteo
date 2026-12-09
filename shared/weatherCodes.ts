/** Codes météorologiques WMO utilisés par Open-Meteo. */
const WEATHER_CODES: Record<number, string> = {
  0: 'Ciel dégagé',
  1: 'Plutôt dégagé',
  2: 'Partiellement nuageux',
  3: 'Couvert',
  45: 'Brouillard',
  48: 'Brouillard givrant',
  51: 'Bruine faible',
  53: 'Bruine modérée',
  55: 'Bruine dense',
  56: 'Bruine verglaçante faible',
  57: 'Bruine verglaçante dense',
  61: 'Pluie faible',
  63: 'Pluie modérée',
  65: 'Pluie forte',
  66: 'Pluie verglaçante faible',
  67: 'Pluie verglaçante forte',
  71: 'Neige faible',
  73: 'Neige modérée',
  75: 'Neige forte',
  77: 'Grains de neige',
  80: 'Averses faibles',
  81: 'Averses modérées',
  82: 'Averses violentes',
  85: 'Averses de neige faibles',
  86: 'Averses de neige fortes',
  95: 'Orage',
  96: 'Orage avec grêle légère',
  99: 'Orage avec grêle forte',
};

export function describeWeatherCode(code: number | null | undefined): string {
  if (code === null || code === undefined || Number.isNaN(code)) return 'Code météo indisponible';
  return WEATHER_CODES[code] ?? `Code météo ${code}`;
}

/** Pictogramme synthétique associé à un code WMO (aucune dépendance externe). */
export function weatherGlyph(code: number | null | undefined): string {
  if (code === null || code === undefined || Number.isNaN(code)) return '◦';
  if (code === 0) return '☀';
  if (code <= 2) return '🌤';
  if (code === 3) return '☁';
  if (code === 45 || code === 48) return '🌫';
  if (code >= 51 && code <= 57) return '🌦';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return '🌧';
  if (code >= 71 && code <= 77) return '❄';
  if (code >= 85 && code <= 86) return '🌨';
  if (code >= 95) return '⛈';
  return '☁';
}

/** Famille visuelle d'un code WMO, utilisée pour colorer les cartes de prévision. */
export type WeatherTone = 'clear' | 'cloud' | 'rain' | 'storm' | 'fog' | 'snow' | 'unknown';

export function weatherTone(code: number | null | undefined): WeatherTone {
  if (code === null || code === undefined || Number.isNaN(code)) return 'unknown';
  if (code === 0) return 'clear';
  if (code <= 3) return 'cloud';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 67) return 'rain';
  if (code >= 71 && code <= 86) return 'snow';
  if (code >= 95) return 'storm';
  if (code >= 80) return 'rain';
  return 'unknown';
}
