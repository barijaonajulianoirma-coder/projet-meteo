import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.js';
import { OPEN_METEO_ATTRIBUTION, OPEN_METEO_TERMS_URL } from '../../shared/sources.js';
import { CoordinateSelector } from './CoordinateSelector.js';
import { Icon, type IconName } from './icons.js';
import { useHealth } from '../hooks/useHealth.js';
import { REFRESH_EVENT, STATUS_EVENT, type WeatherStatusDetail } from '../hooks/useWeather.js';
import { formatUtcInOffset } from '../lib/format.js';
import { STATIC_DATA } from '../lib/dataMode.js';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  end?: boolean;
}

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: 'Surveillance',
    items: [
      { to: '/', label: 'Tableau de bord', icon: 'dashboard', end: true },
      { to: '/#conditions', label: 'Conditions actuelles', icon: 'sun' },
      { to: '/#map', label: 'Carte interactive', icon: 'map' },
    ],
  },
  {
    label: 'Prévisions',
    items: [{ to: '/previsions', label: 'Prévisions détaillées', icon: 'forecast' }],
  },
  {
    label: 'Comparaison',
    items: [{ to: '/comparaison', label: 'Comparaison des villes', icon: 'map' }],
  },
  {
    label: 'Analyse',
    items: [
      { to: '/#chart-temperature', label: 'Température', icon: 'temperature' },
      { to: '/#chart-precipitation', label: 'Précipitations', icon: 'precipitation' },
      { to: '/#chart-wind', label: 'Vent', icon: 'wind' },
      { to: '/#chart-humidity', label: 'Humidité', icon: 'humidity' },
      { to: '/#analysis', label: 'Analyses climatiques', icon: 'climate' },
      { to: '/historique', label: 'Historique ERA5', icon: 'history' },
      { to: '/agronomie', label: 'Étude agronomique', icon: 'climate' },
    ],
  },
  {
    label: 'Outils',
    items: [
      { to: '/historique#exports', label: 'Rapports', icon: 'report' },
      { to: '/methodologie', label: 'Méthodologie', icon: 'shield' },
      { to: '/parametres', label: 'Paramètres', icon: 'settings' },
    ],
  },
];

const MOBILE_NAV: NavItem[] = [
  { to: '/', label: 'Accueil', icon: 'dashboard', end: true },
  { to: '/previsions', label: 'Prévisions', icon: 'forecast' },
  { to: '/comparaison', label: 'Villes', icon: 'map' },
  { to: '/historique', label: 'Historique', icon: 'history' },
  { to: '/methodologie', label: 'Méthode', icon: 'report' },
];

function splitTarget(to: string): { pathname: string; hash: string } {
  const [pathname = '/', hash = ''] = to.split('#');
  return { pathname, hash: hash ? `#${hash}` : '' };
}

function isItemActive(item: NavItem, pathname: string, hash: string): boolean {
  const target = splitTarget(item.to);
  if (target.pathname !== pathname) return false;
  if (target.hash) return target.hash === hash;
  if (item.end) return hash === '' || hash === '#';
  return true;
}

function LiveClock(): JSX.Element {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const date = now.toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const time = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="clock" aria-label={`Date et heure : ${date}, ${time}`}>
      <Icon name="clock" size={16} />
      <div className="clock-text">
        <span className="clock-time">{time}</span>
        <span className="clock-date">{date}</span>
      </div>
    </div>
  );
}

function useHashScroll(): void {
  const location = useLocation();

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    const id = decodeURIComponent(location.hash.slice(1));
    let attempts = 0;
    let timer = 0;

    const tryScroll = (): void => {
      const element = document.getElementById(id);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      attempts += 1;
      if (attempts < 25) timer = window.setTimeout(tryScroll, 80);
    };

    timer = window.setTimeout(tryScroll, 0);
    return () => window.clearTimeout(timer);
  }, [location.pathname, location.hash, location.key]);
}

export function Layout({ children }: { children: ReactNode }): JSX.Element {
  const { required, authenticated, logout } = useAuth();
  const location = useLocation();
  const health = useHealth();
  // Le menu est ancré à la navigation en cours : tout changement d'URL le referme
  // sans avoir besoin d'un effet qui déclencherait un rendu en cascade.
  const [menuAnchorKey, setMenuAnchorKey] = useState<string | null>(null);
  const menuOpen = menuAnchorKey !== null && menuAnchorKey === location.key;
  const setMenuOpen = (open: boolean) => setMenuAnchorKey(open ? location.key : null);
  const [status, setStatus] = useState<WeatherStatusDetail | null>(null);

  useHashScroll();

  useEffect(() => {
    const onStatus = (event: Event) => {
      setStatus((event as CustomEvent<WeatherStatusDetail>).detail);
    };
    window.addEventListener(STATUS_EVENT, onStatus);
    return () => window.removeEventListener(STATUS_EVENT, onStatus);
  }, []);

  const connection =
    health.status === 'online'
      ? { tone: 'ok', label: STATIC_DATA ? 'Open-Meteo direct' : 'API connectée' }
      : health.status === 'offline'
        ? { tone: 'down', label: 'API hors ligne' }
        : { tone: 'waiting', label: 'Connexion…' };

  const lastUpdate =
    status?.fetchedAt && status.utcOffsetSeconds !== null
      ? formatUtcInOffset(status.fetchedAt, status.utcOffsetSeconds)
      : null;

  const appClassName = useMemo(
    () => (menuOpen ? 'app-shell sidebar-open' : 'app-shell'),
    [menuOpen],
  );

  return (
    <div className={appClassName}>
      <div className="atmosphere" aria-hidden="true">
        <span className="atmo-aurora atmo-aurora-a" />
        <span className="atmo-aurora atmo-aurora-b" />
        <span className="atmo-clouds" />
        <span className="atmo-particles" />
        <span className="atmo-radar" />
      </div>

      <a className="skip-link" href="#contenu">
        Aller au contenu principal
      </a>

      <aside className="sidebar" aria-label="Barre latérale">
        <div className="sidebar-head">
          <Link to="/" className="brand" onClick={() => setMenuOpen(false)}>
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-orbit" />
              <span className="brand-core">◎</span>
            </span>
            <span className="brand-text">
              <strong>
                METEO <span>INTELLIGENCE</span>
              </strong>
              <small>Analyse météo &amp; climat</small>
            </span>
          </Link>
          <button
            type="button"
            className="icon-button sidebar-close"
            aria-label="Fermer le menu"
            onClick={() => setMenuOpen(false)}
          >
            <Icon name="close" size={20} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Navigation principale">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="nav-group">
              <p className="nav-group-label">{group.label}</p>
              {group.items.map((item) => {
                const active = isItemActive(item, location.pathname, location.hash);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={active ? 'side-link side-link-active' : 'side-link'}
                    aria-current={active ? 'page' : undefined}
                  >
                    <span className="side-icon">
                      <Icon name={item.icon} size={18} />
                    </span>
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className={`status-pill status-${connection.tone}`}>
            <Icon name={health.status === 'offline' ? 'wifiOff' : 'wifi'} size={14} />
            <span>{connection.label}</span>
          </div>
          <p className="sidebar-source">Open-Meteo · CC BY 4.0</p>
          {required && authenticated && (
            <button type="button" className="button button-ghost button-compact sidebar-logout" onClick={() => void logout()}>
              Se déconnecter
            </button>
          )}
        </div>
      </aside>

      <button
        type="button"
        className="sidebar-scrim"
        aria-label="Fermer le menu"
        tabIndex={menuOpen ? 0 : -1}
        onClick={() => setMenuOpen(false)}
      />

      <div className="app-main">
        <header className="site-header">
          <div className="header-row">
            <button
              type="button"
              className="icon-button sidebar-toggle"
              aria-label="Ouvrir le menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Icon name="menu" size={20} />
            </button>

            <Link to="/" className="brand brand-mobile">
              <span className="brand-mark" aria-hidden="true">
                <span className="brand-core">◎</span>
              </span>
              <span className="brand-text">
                <strong>
                  METEO <span>INTELLIGENCE</span>
                </strong>
                <small>Analyse météo</small>
              </span>
            </Link>

            <CoordinateSelector />

            <div className="header-tools">
              <LiveClock />
              <div className="header-update" title="Dernière récupération réussie des données météo">
                <span className="header-update-label">Dernière MAJ</span>
                <strong className={lastUpdate ? 'header-update-value' : 'header-update-value is-empty'}>
                  {lastUpdate ?? '—'}
                </strong>
              </div>
              <div className={`status-pill status-${connection.tone}`} title={connection.label}>
                <Icon name={health.status === 'offline' ? 'wifiOff' : 'wifi'} size={15} />
                <span>{connection.label}</span>
              </div>
              <button
                type="button"
                className="button button-primary header-refresh"
                onClick={() => window.dispatchEvent(new Event(REFRESH_EVENT))}
              >
                <Icon name="refresh" size={16} />
                <span>Actualiser</span>
              </button>
              {required && authenticated && (
                <button
                  type="button"
                  className="button button-ghost session-logout"
                  onClick={() => void logout()}
                >
                  Se déconnecter
                </button>
              )}
            </div>
          </div>
        </header>

        <main id="contenu" className="content" tabIndex={-1}>
          {children}
        </main>

        <footer className="site-footer">
          <p>
            <strong>Conditions issues de modèles météorologiques.</strong> Les réanalyses ERA5 ne sont pas des mesures
            directes d’une station et ne constituent pas des prévisions.
          </p>
          <p>
            {OPEN_METEO_ATTRIBUTION}{' '}
            <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">
              Documentation Open-Meteo
            </a>{' '}
            ·{' '}
            <a href={OPEN_METEO_TERMS_URL} target="_blank" rel="noreferrer">
              Conditions d’utilisation
            </a>
          </p>
        </footer>
      </div>

      <nav className="mobile-nav" aria-label="Navigation principale">
        {MOBILE_NAV.map((item) => {
          const active = isItemActive(item, location.pathname, location.hash);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={active ? 'mobile-link mobile-link-active' : 'mobile-link'}
              aria-current={active ? 'page' : undefined}
            >
              <Icon name={item.icon} size={20} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
