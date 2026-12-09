import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export const REFRESH_MINUTE_OPTIONS = [5, 15, 30, 60] as const;
export type RefreshMinutes = (typeof REFRESH_MINUTE_OPTIONS)[number];
export type Density = 'comfortable' | 'compact';

interface Preferences {
  refreshMinutes: RefreshMinutes;
  density: Density;
  setRefreshMinutes: (minutes: RefreshMinutes) => void;
  setDensity: (density: Density) => void;
}

const STORAGE_KEY = 'meteo-analyse:preferences';
const DEFAULTS = { refreshMinutes: 15 as RefreshMinutes, density: 'comfortable' as Density };

function readStored(): { refreshMinutes: RefreshMinutes; density: Density } {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    const refreshMinutes = REFRESH_MINUTE_OPTIONS.includes(parsed.refreshMinutes as RefreshMinutes)
      ? (parsed.refreshMinutes as RefreshMinutes)
      : DEFAULTS.refreshMinutes;
    const density: Density = parsed.density === 'compact' ? 'compact' : 'comfortable';
    return { refreshMinutes, density };
  } catch {
    return DEFAULTS;
  }
}

const PreferencesContext = createContext<Preferences | null>(null);

/**
 * Préférences d'affichage locales (aucune donnée métier) : elles pilotent la
 * cadence d'actualisation et la densité visuelle, jamais les valeurs affichées.
 */
export function PreferencesProvider({ children }: { children: ReactNode }): JSX.Element {
  const [state, setState] = useState(() => readStored());

  const persist = useCallback((next: { refreshMinutes: RefreshMinutes; density: Density }) => {
    setState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Stockage indisponible : les préférences restent en mémoire.
    }
  }, []);

  const setRefreshMinutes = useCallback(
    (refreshMinutes: RefreshMinutes) => persist({ ...state, refreshMinutes }),
    [persist, state],
  );

  const setDensity = useCallback(
    (density: Density) => persist({ ...state, density }),
    [persist, state],
  );

  useEffect(() => {
    document.documentElement.dataset.density = state.density;
  }, [state.density]);

  const value = useMemo<Preferences>(
    () => ({ ...state, setRefreshMinutes, setDensity }),
    [state, setRefreshMinutes, setDensity],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): Preferences {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences doit être utilisé dans PreferencesProvider');
  return context;
}
