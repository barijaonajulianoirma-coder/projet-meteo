import { Link } from 'react-router-dom';
import { useAuth } from '../auth.js';
import { useCoordinates } from '../coordinates.js';
import { CoordinateSelector } from '../components/CoordinateSelector.js';
import { Icon } from '../components/icons.js';
import { PageHeader } from '../components/ui.js';
import { REFRESH_MINUTE_OPTIONS, usePreferences } from '../preferences.js';
import { OPEN_METEO_ATTRIBUTION, OPEN_METEO_TERMS_URL } from '../../shared/sources.js';

export function Settings(): JSX.Element {
  const { refreshMinutes, setRefreshMinutes, density, setDensity } = usePreferences();
  const { coordinates } = useCoordinates();
  const { required, authenticated, username, logout } = useAuth();

  return (
    <>
      <PageHeader
        title="Paramètres"
        intro="Préférences locales d'affichage et rappel de l'architecture des données."
      />

      <div className="settings-grid">
        <section className="card settings-card" aria-labelledby="settings-location">
          <div className="card-heading">
            <span className="icon-chip icon-chip-blue" aria-hidden="true">
              <Icon name="map" size={18} />
            </span>
            <div>
              <h2 id="settings-location">Localisation</h2>
              <p className="card-subtitle">Les coordonnées actives pilotent toutes les pages.</p>
            </div>
          </div>
          <CoordinateSelector />
          <p className="settings-value">
            Position courante : {coordinates.latitude.toFixed(4)}, {coordinates.longitude.toFixed(4)}
          </p>
        </section>

        <section className="card settings-card" aria-labelledby="settings-refresh">
          <div className="card-heading">
            <span className="icon-chip icon-chip-cyan" aria-hidden="true">
              <Icon name="refresh" size={18} />
            </span>
            <div>
              <h2 id="settings-refresh">Actualisation</h2>
              <p className="card-subtitle">Cadence de rafraîchissement lorsque l'onglet est visible.</p>
            </div>
          </div>
          <div className="chip-row" role="group" aria-label="Cadence d'actualisation">
            {REFRESH_MINUTE_OPTIONS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={minutes === refreshMinutes ? 'chip chip-active' : 'chip'}
                aria-pressed={minutes === refreshMinutes}
                onClick={() => setRefreshMinutes(minutes)}
              >
                {minutes} min
              </button>
            ))}
          </div>
          <p className="settings-value">
            Le serveur met les prévisions en cache 15 minutes : une cadence plus courte réutilise le cache.
          </p>
        </section>

        <section className="card settings-card" aria-labelledby="settings-density">
          <div className="card-heading">
            <span className="icon-chip icon-chip-violet" aria-hidden="true">
              <Icon name="dashboard" size={18} />
            </span>
            <div>
              <h2 id="settings-density">Densité d'affichage</h2>
              <p className="card-subtitle">Ajuste l'espacement des cartes et des graphiques.</p>
            </div>
          </div>
          <div className="chip-row" role="group" aria-label="Densité d'affichage">
            <button
              type="button"
              className={density === 'comfortable' ? 'chip chip-active' : 'chip'}
              aria-pressed={density === 'comfortable'}
              onClick={() => setDensity('comfortable')}
            >
              Confortable
            </button>
            <button
              type="button"
              className={density === 'compact' ? 'chip chip-active' : 'chip'}
              aria-pressed={density === 'compact'}
              onClick={() => setDensity('compact')}
            >
              Compacte
            </button>
          </div>
        </section>

        <section className="card settings-card" aria-labelledby="settings-architecture">
          <div className="card-heading">
            <span className="icon-chip icon-chip-teal" aria-hidden="true">
              <Icon name="database" size={18} />
            </span>
            <div>
              <h2 id="settings-architecture">Architecture des données</h2>
              <p className="card-subtitle">Séparation stricte entre collecte et consultation.</p>
            </div>
          </div>
          <ul className="settings-list">
            <li>
              <strong>API Express</strong> — seul appelant d'Open-Meteo, validation Zod et cache mémoire.
            </li>
            <li>
              <strong>Pipeline ETL Dagster</strong> — assets <code>archive_raw</code>,{' '}
              <code>archive_snapshot</code>, <code>forecast_raw</code>, <code>forecast_snapshot</code> et base
              SQLite dédiée, indépendants du dashboard.
            </li>
            <li>
              <strong>Dashboard React</strong> — lecture seule des données exposées par l'API ; aucun calcul ETL
              ni écriture en base.
            </li>
          </ul>
        </section>

        <section className="card settings-card" aria-labelledby="settings-sources">
          <div className="card-heading">
            <span className="icon-chip icon-chip-amber" aria-hidden="true">
              <Icon name="shield" size={18} />
            </span>
            <div>
              <h2 id="settings-sources">Sources et licences</h2>
              <p className="card-subtitle">Données météorologiques ouvertes.</p>
            </div>
          </div>
          <p className="settings-value">{OPEN_METEO_ATTRIBUTION}</p>
          <div className="chip-row">
            <a className="button button-secondary button-compact" href={OPEN_METEO_TERMS_URL} target="_blank" rel="noreferrer">
              Conditions d'utilisation
            </a>
            <Link className="button button-ghost button-compact" to="/methodologie">
              Méthodologie complète
            </Link>
          </div>
        </section>

        {required && authenticated && (
          <section className="card settings-card" aria-labelledby="settings-session">
            <div className="card-heading">
              <span className="icon-chip icon-chip-red" aria-hidden="true">
                <Icon name="shield" size={18} />
              </span>
              <div>
                <h2 id="settings-session">Session</h2>
                <p className="card-subtitle">Connecté en tant que {username ?? 'utilisateur'}.</p>
              </div>
            </div>
            <button type="button" className="button button-secondary" onClick={() => void logout()}>
              Se déconnecter
            </button>
          </section>
        )}
      </div>
    </>
  );
}
