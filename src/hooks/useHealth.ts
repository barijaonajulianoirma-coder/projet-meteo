import { useEffect, useState } from 'react';

export type HealthStatus = 'checking' | 'online' | 'offline';

export interface HealthState {
  status: HealthStatus;
  checkedAt: string | null;
  uptimeSeconds: number | null;
}

const POLL_MS = 60_000;

/**
 * Sonde `GET /api/health` : reflète l'état réel du serveur, sans rien simuler.
 * En cas d'échec réseau, l'état passe à `offline` sans erreur console.
 */
export function useHealth(): HealthState {
  const [state, setState] = useState<HealthState>({
    status: 'checking',
    checkedAt: null,
    uptimeSeconds: null,
  });

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function check(): Promise<void> {
      try {
        const response = await fetch('/api/health', {
          headers: { accept: 'application/json' },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as { timestamp?: string; uptimeSeconds?: number };
        if (!active) return;
        setState({
          status: 'online',
          checkedAt: body.timestamp ?? new Date().toISOString(),
          uptimeSeconds: typeof body.uptimeSeconds === 'number' ? body.uptimeSeconds : null,
        });
      } catch {
        if (!active || controller.signal.aborted) return;
        setState((previous) => ({ ...previous, status: 'offline' }));
      }
    }

    void check();
    const timer = window.setInterval(() => void check(), POLL_MS);

    return () => {
      active = false;
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  return state;
}
