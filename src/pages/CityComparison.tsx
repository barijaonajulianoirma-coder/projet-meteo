import { useMemo, useState, type CSSProperties } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatFRHour } from '../../shared/dates.js';
import { describeWeatherCode, weatherGlyph } from '../../shared/weatherCodes.js';
import { CHART, ChartTooltip, chartAxis, chartGrid, chartLegend } from '../components/charts.js';
import { Icon } from '../components/icons.js';
import { ChartPanel, EmptyState, PageHeader } from '../components/ui.js';
import { COORDINATE_PRESETS } from '../coordinates.js';
import { useCityComparison, type CityForecastEntry } from '../hooks/useCityComparison.js';
import {
  ANALYSIS_PERIODS,
  buildPrecipitationBars,
  buildTemperatureBars,
  buildTemperatureSeries,
  cityColor,
  summarizeCity,
  temperatureExtent,
  type AnalysisDays,
} from '../lib/cityComparison.js';
import { formatNumber, formatUtcInOffset } from '../lib/format.js';
import { MADAGASCAR_OUTLINE_PATH, project } from '../lib/madagascar.js';

function withUnit(value: number | null, unit: string, digits: 0 | 1 = 1): string {
  const formatted = formatNumber(value, digits);
  return formatted === '—' ? formatted : `${formatted} ${unit}`;
}

function temperatureFill(value: number | null, min: number | null, max: number | null): string {
  if (value === null || min === null || max === null) return '#64748b';
  const ratio = max > min ? (value - min) / (max - min) : 0.5;
  const hue = 205 - Math.min(1, Math.max(0, ratio)) * 185;
  return `hsl(${hue.toFixed(0)} 88% 62%)`;
}

function CityKpiCard({
  entry,
  days,
  onRetry,
}: {
  entry: CityForecastEntry;
  days: AnalysisDays;
  onRetry: () => void;
}): JSX.Element {
  const { city, data, error, loading, stale } = entry;
  const summary = data ? summarizeCity(data, days) : null;
  const tempUnit = data?.units.current['temperature_2m'] ?? '°C';
  const humidityUnit = data?.units.current['relative_humidity_2m'] ?? '%';
  const precipUnit = data?.units.current['precipitation'] ?? 'mm';
  const windUnit = data?.units.current['wind_speed_10m'] ?? 'km/h';
  const style = { '--city-accent': cityColor(city.name) } as CSSProperties;

  return (
    <article
      className={`city-kpi${data ? '' : ' city-kpi-unavailable'}`}
      style={style}
      aria-busy={loading}
      title={error ?? undefined}
    >
      <header className="city-kpi-head">
        <div>
          <h3>{city.name}</h3>
          <p>
            {city.region ? `${city.region} · ` : ''}
            {city.latitude.toFixed(3)}, {city.longitude.toFixed(3)}
          </p>
        </div>
        <span className={data ? 'city-kpi-glyph' : 'city-kpi-glyph is-empty'} aria-hidden="true">
          {data ? weatherGlyph(data.current?.weatherCode) : '○'}
        </span>
      </header>

      {!data && loading && (
        <div className="city-kpi-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          <span>Chargement…</span>
        </div>
      )}

      {!data && !loading && (
        <div className="city-kpi-missing">
          <p className="city-kpi-missing-title">Données indisponibles</p>
          <p className="city-kpi-missing-reason">{error ?? 'Aucune donnée retournée par l’API pour cette ville.'}</p>
          <button type="button" className="button button-secondary button-compact" onClick={onRetry}>
            Réessayer
          </button>
        </div>
      )}

      {data && summary && (
        <>
          <div className="city-kpi-hero">
            <p className="city-kpi-temp">
              {formatNumber(summary.current)}
              <small>{tempUnit}</small>
            </p>
            <p className="city-kpi-desc">
              {describeWeatherCode(data.current?.weatherCode)}
              {summary.apparent !== null && (
                <span>Ressenti {withUnit(summary.apparent, tempUnit)}</span>
              )}
            </p>
          </div>

          <dl className="city-kpi-metrics">
            <div>
              <dt>Min. période</dt>
              <dd>{withUnit(summary.min, tempUnit)}</dd>
            </div>
            <div>
              <dt>Max. période</dt>
              <dd>{withUnit(summary.max, tempUnit)}</dd>
            </div>
            <div>
              <dt>Humidité</dt>
              <dd>{withUnit(summary.humidity, humidityUnit, 0)}</dd>
            </div>
            <div>
              <dt>Précip. cumul</dt>
              <dd>{withUnit(summary.precipitationTotal, precipUnit)}</dd>
            </div>
            <div>
              <dt>Vent</dt>
              <dd>{withUnit(summary.windSpeed, windUnit)}</dd>
            </div>
            <div>
              <dt>Couverture</dt>
              <dd>
                {summary.daysWithData}/{days} j
              </dd>
            </div>
          </dl>

          <footer className="city-kpi-foot">
            <span>{formatUtcInOffset(data.fetchedAt, data.utcOffsetSeconds)}</span>
            {stale && <span className="city-kpi-stale">Données précédentes</span>}
            {!stale && error && <span className="city-kpi-stale">Actualisation échouée</span>}
          </footer>
        </>
      )}
    </article>
  );
}

export function CityComparison(): JSX.Element {
  const { entries, loading, refresh } = useCityComparison();
  const [selectedNames, setSelectedNames] = useState<string[]>(() =>
    COORDINATE_PRESETS.map((city) => city.name),
  );
  const [days, setDays] = useState<AnalysisDays>(7);

  const selectedEntries = useMemo(
    () => entries.filter((entry) => selectedNames.includes(entry.city.name)),
    [entries, selectedNames],
  );
  const availableEntries = selectedEntries.filter((entry) => entry.data !== null);
  const failedEntries = selectedEntries.filter((entry) => !entry.data && !entry.loading);
  const periodLabel = ANALYSIS_PERIODS.find((period) => period.days === days)?.label ?? `${days} jours`;

  const temperatureSeries = useMemo(
    () => buildTemperatureSeries(availableEntries, days),
    [availableEntries, days],
  );
  const temperatureBars = useMemo(
    () => buildTemperatureBars(availableEntries, days),
    [availableEntries, days],
  );
  const precipitationBars = useMemo(
    () => buildPrecipitationBars(availableEntries, days),
    [availableEntries, days],
  );
  const extent = useMemo(() => temperatureExtent(availableEntries, days), [availableEntries, days]);

  const firstData = availableEntries[0]?.data ?? null;
  const tempUnit = firstData?.units.current['temperature_2m'] ?? '°C';
  const precipUnit = firstData?.units.current['precipitation'] ?? 'mm';
  const humidityUnit = firstData?.units.current['relative_humidity_2m'] ?? '%';
  const windUnit = firstData?.units.current['wind_speed_10m'] ?? 'km/h';
  const latest = availableEntries.reduce<CityForecastEntry | null>(
    (best, entry) =>
      !best || Date.parse(entry.data!.fetchedAt) > Date.parse(best.data!.fetchedAt) ? entry : best,
    null,
  );

  const hasTemperatureBars = temperatureBars.some((row) =>
    [row.current, row.apparent, row.min, row.max].some((value) => value !== null),
  );
  const hasTemperatureSeries = temperatureSeries.series.length > 0;
  const hasPrecipitation = precipitationBars.some((row) => row.total !== null);

  function toggleCity(name: string): void {
    setSelectedNames((previous) => {
      const next = new Set(previous);
      if (next.has(name)) {
        if (next.size <= 2) return previous;
        next.delete(name);
      } else {
        next.add(name);
      }
      return COORDINATE_PRESETS.map((city) => city.name).filter((cityName) => next.has(cityName));
    });
  }

  function renderRow(entry: CityForecastEntry): JSX.Element {
    const summary = entry.data ? summarizeCity(entry.data, days) : null;
    return (
      <tr key={entry.city.name} className={entry.data ? undefined : 'city-row-missing'}>
        <td>
          <span className="city-table-name">
            <span className="city-dot" style={{ background: cityColor(entry.city.name) }} aria-hidden="true" />
            <span>
              {entry.city.name}
              <small>{entry.data ? entry.city.region : 'Données indisponibles'}</small>
            </span>
          </span>
        </td>
        <td className={`num${summary?.current == null ? ' missing' : ''}`}>
          {withUnit(summary?.current ?? null, tempUnit)}
        </td>
        <td className={`num${summary?.apparent == null ? ' missing' : ''}`}>
          {withUnit(summary?.apparent ?? null, tempUnit)}
        </td>
        <td className={`num${summary?.min == null ? ' missing' : ''}`}>
          {withUnit(summary?.min ?? null, tempUnit)}
        </td>
        <td className={`num${summary?.max == null ? ' missing' : ''}`}>
          {withUnit(summary?.max ?? null, tempUnit)}
        </td>
        <td className={`num${summary?.humidity == null ? ' missing' : ''}`}>
          {withUnit(summary?.humidity ?? null, humidityUnit, 0)}
        </td>
        <td className={`num${summary?.precipitationTotal == null ? ' missing' : ''}`}>
          {withUnit(summary?.precipitationTotal ?? null, precipUnit)}
        </td>
        <td className={`num${summary?.windSpeed == null ? ' missing' : ''}`}>
          {withUnit(summary?.windSpeed ?? null, windUnit)}
        </td>
        <td className={`num${!summary ? ' missing' : ''}`}>
          {summary ? `${summary.daysWithData}/${days} j` : '—'}
        </td>
      </tr>
    );
  }

  return (
    <>
      <PageHeader
        title="Comparaison des villes"
        intro={
          <>
            Six villes de Madagascar, mêmes indicateurs et même période. Données Open-Meteo récupérées à la demande
            {latest?.data
              ? ` · dernière MAJ ${formatUtcInOffset(latest.data.fetchedAt, latest.data.utcOffsetSeconds)}`
              : ''}
            .
          </>
        }
        actions={
          <>
            <span className="live-chip">
              <span className="live-dot" aria-hidden="true" />
              {availableEntries.length}/{selectedEntries.length} villes disponibles
            </span>
            <button
              type="button"
              className="button button-secondary button-compact"
              onClick={refresh}
              disabled={loading}
            >
              <Icon name="refresh" size={15} />
              Actualiser
            </button>
          </>
        }
      />

      <section className="filters-panel city-filters" aria-label="Filtres de comparaison">
        <div className="dashboard-filters">
          <div className="filter-group city-filter-cities">
            <span className="filter-label">Villes comparées</span>
            <div className="chip-row" role="group" aria-label="Sélection des villes">
              {COORDINATE_PRESETS.map((city) => {
                const active = selectedNames.includes(city.name);
                return (
                  <button
                    key={city.name}
                    type="button"
                    className={active ? 'chip chip-active' : 'chip'}
                    aria-pressed={active}
                    onClick={() => toggleCity(city.name)}
                  >
                    <span className="city-chip-dot" style={{ background: cityColor(city.name) }} aria-hidden="true" />
                    {city.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="filter-group">
            <span className="filter-label">Période d’analyse</span>
            <div className="chip-row" role="group" aria-label="Période d’analyse">
              {ANALYSIS_PERIODS.map((period) => (
                <button
                  key={period.days}
                  type="button"
                  className={period.days === days ? 'chip chip-active' : 'chip'}
                  aria-pressed={period.days === days}
                  onClick={() => setDays(period.days)}
                >
                  {period.label}
                </button>
              ))}
            </div>
          </div>

          <p className="filter-summary">
            {selectedEntries.length} villes · {availableEntries.length} avec données · {periodLabel}
          </p>
        </div>
        <p className="filter-note">
          Au moins deux villes sont nécessaires à la comparaison. Les valeurs absentes ne sont ni estimées ni remplacées.
        </p>
      </section>

      {availableEntries.length === 0 && !loading && (
        <EmptyState title="Aucune donnée disponible">
          <p>
            L’API météo n’a retourné aucune donnée pour les villes sélectionnées. Vérifiez votre connexion puis
            actualisez ; aucune valeur n’est générée localement.
          </p>
        </EmptyState>
      )}

      <>
        {failedEntries.length > 0 && (
            <div className="alert alert-warning" role="status">
              <p>
                <strong>Données indisponibles pour {failedEntries.map((entry) => entry.city.name).join(', ')}.</strong>
              </p>
              <p className="alert-reason">
                Les autres villes restent comparables. Aucune valeur n’a été inventée pour les villes manquantes.
              </p>
            </div>
          )}

          <section aria-labelledby="city-kpi-heading" className="city-kpi-section">
            <div className="section-heading-row">
              <div>
                <p className="eyebrow">
                  <Icon name="compass" size={13} /> Synthèse inter-villes
                </p>
                <h2 id="city-kpi-heading" className="section-title">
                  Indicateurs par ville
                </h2>
              </div>
              <span className="section-meta">Période : {periodLabel}</span>
            </div>
            <div className="city-kpi-grid">
              {selectedEntries.map((entry) => (
                <CityKpiCard key={entry.city.name} entry={entry} days={days} onRetry={refresh} />
              ))}
            </div>
          </section>

          {hasTemperatureBars && (
            <ChartPanel
              title="Températures comparées"
              description={`Valeurs actuelles, ressenties et extrêmes sur ${periodLabel.toLowerCase()} · unité : ${tempUnit}.`}
              ariaLabel="Graphique comparatif des températures minimales, maximales, actuelles et ressenties par ville"
            >
              <ResponsiveContainer width="100%" height={360}>
                <BarChart
                  layout="vertical"
                  data={temperatureBars}
                  margin={{ top: 8, right: 24, left: 8, bottom: 0 }}
                  barGap={2}
                >
                  <CartesianGrid {...chartGrid} vertical />
                  <XAxis type="number" unit={` ${tempUnit}`} {...chartAxis} />
                  <YAxis
                    type="category"
                    dataKey="city"
                    width={106}
                    {...chartAxis}
                    tick={{ ...chartAxis.tick, fontSize: 11 }}
                  />
                  <Legend {...chartLegend} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148, 197, 255, 0.06)' }} />
                  <Bar dataKey="min" name="Min." unit={` ${tempUnit}`} fill={CHART.tempMin} radius={[0, 3, 3, 0]} />
                  <Bar dataKey="max" name="Max." unit={` ${tempUnit}`} fill={CHART.tempMax} radius={[0, 3, 3, 0]} />
                  <Bar
                    dataKey="current"
                    name="Actuelle"
                    unit={` ${tempUnit}`}
                    fill={CHART.temperature}
                    radius={[0, 3, 3, 0]}
                  />
                  <Bar
                    dataKey="apparent"
                    name="Ressentie"
                    unit={` ${tempUnit}`}
                    fill={CHART.tempMean}
                    radius={[0, 3, 3, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          )}

          {hasTemperatureSeries && (
            <ChartPanel
              title="Évolution des températures"
              description={`Heures locales · ${periodLabel} · une courbe par ville. Les interruptions correspondent aux valeurs absentes.`}
              ariaLabel="Graphique d’évolution des températures horaires des villes sélectionnées"
            >
              <ResponsiveContainer width="100%" height={340}>
                <LineChart data={temperatureSeries.points} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
                  <CartesianGrid {...chartGrid} />
                  <XAxis
                    dataKey="time"
                    tickFormatter={formatFRHour}
                    interval={Math.max(0, Math.floor(temperatureSeries.points.length / 8) - 1)}
                    {...chartAxis}
                  />
                  <YAxis unit={` ${tempUnit}`} width={56} domain={['auto', 'auto']} {...chartAxis} />
                  <Legend {...chartLegend} />
                  <Tooltip
                    content={<ChartTooltip labelFormatter={(label) => formatFRHour(label)} />}
                    cursor={{ stroke: CHART.grid, strokeWidth: 1 }}
                  />
                  {temperatureSeries.series.map((serie) => (
                    <Line
                      key={serie.key}
                      type="monotone"
                      dataKey={serie.key}
                      name={serie.name}
                      unit={` ${tempUnit}`}
                      stroke={serie.color}
                      strokeWidth={2}
                      dot={false}
                      connectNulls={false}
                      activeDot={{ r: 3.5, strokeWidth: 0 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </ChartPanel>
          )}

          {hasPrecipitation && (
            <ChartPanel
              title="Précipitations comparées"
              description={`Cumul journalier sur ${periodLabel.toLowerCase()} · unité : ${precipUnit}. Un cumul nul correspond à des jours sans précipitation signalée.`}
              ariaLabel="Graphique comparatif des précipitations cumulées par ville"
            >
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={precipitationBars} margin={{ top: 8, right: 18, left: 0, bottom: 0 }}>
                  <CartesianGrid {...chartGrid} />
                  <XAxis dataKey="city" interval={0} {...chartAxis} tick={{ ...chartAxis.tick, fontSize: 10 }} />
                  <YAxis unit={` ${precipUnit}`} width={56} {...chartAxis} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(148, 197, 255, 0.06)' }} />
                  <Bar dataKey="total" name={`Cumul ${periodLabel.toLowerCase()}`} unit={` ${precipUnit}`} radius={[3, 3, 0, 0]}>
                    {precipitationBars.map((row) => (
                      <Cell key={row.city} fill={row.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartPanel>
          )}

          <section className="chart-panel city-map-panel" aria-labelledby="city-map-heading">
            <div className="chart-header">
              <div>
                <h2 id="city-map-heading">Carte des six villes</h2>
                <p className="chart-description">
                  Coordonnées GPS réelles · couleur selon la température actuelle · cliquez un repère pour l’ajouter ou
                  le retirer de la comparaison.
                </p>
              </div>
              <span className="section-meta">Madagascar</span>
            </div>

            <div className="city-map-layout">
              <div className="city-map-viewport">
                <svg
                  className="city-map-svg"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="xMidYMid meet"
                  role="img"
                  aria-label="Carte schématique de Madagascar avec les six villes et leur température actuelle"
                >
                  <defs>
                    <linearGradient id="comparison-land" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="rgba(22, 139, 255, 0.34)" />
                      <stop offset="55%" stopColor="rgba(0, 217, 255, 0.18)" />
                      <stop offset="100%" stopColor="rgba(0, 229, 176, 0.1)" />
                    </linearGradient>
                    <linearGradient id="comparison-edge" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#00d9ff" />
                      <stop offset="100%" stopColor="#00e5b0" />
                    </linearGradient>
                    <pattern id="comparison-grid" width="6.25" height="6.25" patternUnits="userSpaceOnUse">
                      <path
                        d="M 6.25 0 L 0 0 0 6.25"
                        fill="none"
                        stroke="rgba(148, 197, 255, 0.1)"
                        strokeWidth="0.18"
                      />
                    </pattern>
                  </defs>
                  <rect x="0" y="0" width="100" height="100" fill="url(#comparison-grid)" />
                  <path
                    d={MADAGASCAR_OUTLINE_PATH}
                    fill="url(#comparison-land)"
                    stroke="url(#comparison-edge)"
                    strokeWidth="0.45"
                  />

                  {entries.map((entry) => {
                    const { x, y } = project(entry.city.longitude, entry.city.latitude);
                    const summary = entry.data ? summarizeCity(entry.data, days) : null;
                    const selected = selectedNames.includes(entry.city.name);
                    const fill = temperatureFill(summary?.current ?? null, extent.min, extent.max);
                    const labelAnchor = x > 72 ? 'end' : 'start';
                    const labelX = x + (x > 72 ? -3.4 : 3.4);
                    const cityTitle = `${entry.city.name} : ${
                      summary ? withUnit(summary.current, tempUnit) : 'données indisponibles'
                    }`;
                    return (
                      <g
                        key={entry.city.name}
                        className={`city-map-marker${selected ? ' is-selected' : ''}${
                          entry.data ? '' : ' is-missing'
                        }`}
                        role="button"
                        tabIndex={0}
                        aria-label={`${entry.city.name} — ${cityTitle}`}
                        aria-pressed={selected}
                        onClick={() => toggleCity(entry.city.name)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            toggleCity(entry.city.name);
                          }
                        }}
                      >
                        <title>{cityTitle}</title>
                        {selected && (
                          <circle cx={x} cy={y} r="4.3" fill="none" stroke={fill} strokeWidth="0.7" opacity="0.5" />
                        )}
                        <circle cx={x} cy={y} r="2.4" fill={fill} stroke="#06101f" strokeWidth="0.6" />
                        <circle cx={x} cy={y} r="0.8" fill="#f8fbff" />
                        <text
                          x={labelX}
                          y={y + 0.9}
                          textAnchor={labelAnchor}
                          className="city-map-label"
                          fill={selected ? '#f1f5f9' : '#94a3b8'}
                        >
                          {entry.city.name}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              <aside className="city-map-side" aria-label="Légende et valeurs de la carte">
                <div className="city-map-legend">
                  <span className="filter-label">Température actuelle</span>
                  <span className="map-legend-scale" style={{ '--layer': '#fb923c' } as CSSProperties}>
                    <span className="map-legend-bar" />
                  </span>
                  <span className="city-map-legend-values">
                    {withUnit(extent.min, tempUnit)} → {withUnit(extent.max, tempUnit)}
                  </span>
                  <span className="city-map-legend-missing">Gris : donnée indisponible</span>
                </div>

                <ul className="city-map-list">
                  {selectedEntries.map((entry) => {
                    const summary = entry.data ? summarizeCity(entry.data, days) : null;
                    return (
                      <li key={entry.city.name}>
                        <span className="city-dot" style={{ background: cityColor(entry.city.name) }} aria-hidden="true" />
                        <span className="city-map-list-name">{entry.city.name}</span>
                        <strong>{withUnit(summary?.current ?? null, tempUnit)}</strong>
                        <small>{withUnit(summary?.precipitationTotal ?? null, precipUnit)}</small>
                      </li>
                    );
                  })}
                </ul>

                <p className="city-map-note">
                  Contour schématique ; seules les positions des villes sont issues de leurs coordonnées GPS. Les
                  précipitations affichées sont les cumuls de la période sélectionnée.
                </p>
              </aside>
            </div>
          </section>

          <section aria-labelledby="city-table-heading">
            <div className="section-heading-row">
              <div>
                <h2 id="city-table-heading" className="section-title">
                  Tableau statistique récapitulatif
                </h2>
                <p className="card-subtitle">
                  Valeurs brutes de l’API, arrondies à l’affichage. Aucune correction ni interpolation.
                </p>
              </div>
              <span className="section-meta">{periodLabel}</span>
            </div>

            <div className="table-wrap city-table-wrap">
              <table>
                <caption className="sr-only">
                  Comparaison des indicateurs météorologiques des villes sélectionnées sur {periodLabel.toLowerCase()}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Ville</th>
                    <th scope="col" className="num">
                      Actuelle ({tempUnit})
                    </th>
                    <th scope="col" className="num">
                      Ressentie ({tempUnit})
                    </th>
                    <th scope="col" className="num">
                      Min. ({tempUnit})
                    </th>
                    <th scope="col" className="num">
                      Max. ({tempUnit})
                    </th>
                    <th scope="col" className="num">
                      Humidité ({humidityUnit})
                    </th>
                    <th scope="col" className="num">
                      Précip. ({precipUnit})
                    </th>
                    <th scope="col" className="num">
                      Vent ({windUnit})
                    </th>
                    <th scope="col" className="num">
                      Couverture
                    </th>
                  </tr>
                </thead>
                <tbody>{selectedEntries.map(renderRow)}</tbody>
              </table>
            </div>

            <p className="page-disclaimer">
              Source : Open-Meteo, modèle de prévision exposé par l’API existante. Les villes sans réponse restent
              explicitement indisponibles. Pression, UV, visibilité et couverture nuageuse ne font pas partie du contrat
              API actuel et ne sont pas affichés.
            </p>
          </section>
      </>

      {loading && availableEntries.length === 0 && <p className="city-loading-note">Chargement des six villes…</p>}
    </>
  );
}
