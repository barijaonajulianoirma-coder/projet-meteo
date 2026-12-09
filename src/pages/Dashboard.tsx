import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TooltipProps } from 'recharts';
import { useState } from 'react';
import { formatFRHour, formatFRWeekday } from '../../shared/dates.js';
import { describeWeatherCode, weatherGlyph } from '../../shared/weatherCodes.js';
import { localityName, useCoordinates } from '../coordinates.js';
import { useWeather } from '../hooks/useWeather.js';
import { useHealth } from '../hooks/useHealth.js';
import { DashboardAnalysis } from '../components/DashboardAnalysis.js';
import { CommandCenter } from '../components/CommandCenter.js';
import { ClimateIntelligence } from '../components/ClimateIntelligence.js';
import { Icon, type IconName } from '../components/icons.js';
import { Link } from 'react-router-dom';
import {
  AreaGradient,
  BarGradient,
  CHART,
  ChartTooltip,
  buildHistogram,
  chartAxis,
  chartGrid,
  chartLegend,
} from '../components/charts.js';
import {
  ChartPanel,
  EmptyState,
  ErrorMessage,
  Loading,
  PageHeader,
  Sparkline,
} from '../components/ui.js';
import {
  MISSING_VALUE,
  formatDuration,
  formatNumber,
  formatOffset,
  formatUtcInOffset,
  withUnit,
} from '../lib/format.js';

type Horizon = '24h' | '48h' | '7d';
type VariableFocus = 'all' | 'temperature' | 'precipitation' | 'humidity' | 'wind';

const HORIZONS: { id: Horizon; label: string; hours: number; suffix: string }[] = [
  { id: '24h', label: '24 h', hours: 24, suffix: '24 prochaines heures' },
  { id: '48h', label: '48 h', hours: 48, suffix: '48 prochaines heures' },
  { id: '7d', label: '7 jours', hours: 168, suffix: '7 prochains jours' },
];

const VARIABLES: { id: VariableFocus; label: string }[] = [
  { id: 'all', label: 'Toutes' },
  { id: 'temperature', label: 'Température' },
  { id: 'precipitation', label: 'Précipitations' },
  { id: 'humidity', label: 'Humidité' },
  { id: 'wind', label: 'Vent' },
];

/** Position relative d'une plage min-max sur l'amplitude de la semaine. */
function rangeStyle(
  min: number | null,
  max: number | null,
  weekMin: number | null,
  weekMax: number | null,
): { left: string; width: string } | null {
  if (min === null || max === null || weekMin === null || weekMax === null) return null;
  const span = weekMax - weekMin;
  if (span <= 0) return { left: '0%', width: '100%' };
  const left = ((min - weekMin) / span) * 100;
  const width = Math.max(((max - min) / span) * 100, 4);
  return { left: `${left}%`, width: `${Math.min(width, 100 - left)}%` };
}

/** Infobulle de l'amplitude quotidienne : lit la ligne source, pas les séries empilées. */
function DailyRangeTooltip({ active, payload }: TooltipProps<number, string>): JSX.Element | null {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as
    | { date: string; min: number | null; max: number | null; mean: number | null }
    | undefined;
  if (!row) return null;
  return (
    <div className="custom-tooltip chart-tooltip">
      <p className="tooltip-label">{row.date}</p>
      <ul className="tooltip-rows">
        <li>
          <span className="tooltip-dot" style={{ background: CHART.tempMax }} aria-hidden="true" />
          <span className="tooltip-name">Maximum</span>
          <span className="tooltip-value">{withUnit(row.max, '°C')}</span>
        </li>
        <li>
          <span className="tooltip-dot" style={{ background: CHART.tempMean }} aria-hidden="true" />
          <span className="tooltip-name">Moyenne</span>
          <span className="tooltip-value">{withUnit(row.mean, '°C')}</span>
        </li>
        <li>
          <span className="tooltip-dot" style={{ background: CHART.tempMin }} aria-hidden="true" />
          <span className="tooltip-name">Minimum</span>
          <span className="tooltip-value">{withUnit(row.min, '°C')}</span>
        </li>
      </ul>
    </div>
  );
}

function finiteValues(values: readonly (number | null | undefined)[]): number[] {
  return values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
}

function meanOf(values: readonly (number | null | undefined)[]): number | null {
  const clean = finiteValues(values);
  if (clean.length === 0) return null;
  return clean.reduce((total, value) => total + value, 0) / clean.length;
}

function sumOf(values: readonly (number | null | undefined)[]): number | null {
  const clean = finiteValues(values);
  if (clean.length === 0) return null;
  return clean.reduce((total, value) => total + value, 0);
}

function percentDelta(current: number | null, baseline: number | null): number | null {
  if (current === null || baseline === null || baseline === 0) return null;
  const delta = ((current - baseline) / Math.abs(baseline)) * 100;
  return Number.isFinite(delta) ? delta : null;
}

interface KpiDefinition {
  id: string;
  group: Exclude<VariableFocus, 'all'>;
  label: string;
  value: number | null;
  unit: string;
  icon: IconName;
  tone: string;
  spark: (number | null)[];
  detail: string;
  delta: number | null;
  deltaLabel: string;
}

function KpiCard({ kpi }: { kpi: KpiDefinition }): JSX.Element {
  const toneClass =
    kpi.delta === null
      ? 'kpi-flat'
      : kpi.delta > 0.05
        ? 'kpi-up'
        : kpi.delta < -0.05
          ? 'kpi-down'
          : 'kpi-flat';
  const TrendIcon = kpi.delta === null ? 'minus' : kpi.delta > 0.05 ? 'arrowUp' : kpi.delta < -0.05 ? 'arrowDown' : 'minus';

  return (
    <article className={`kpi-card kpi-${kpi.tone}`}>
      <div className="kpi-top">
        <span className="icon-chip kpi-icon" aria-hidden="true">
          <Icon name={kpi.icon} size={18} />
        </span>
        {kpi.delta !== null ? (
          <span className={`kpi-delta ${toneClass}`}>
            <Icon name={TrendIcon} size={13} />
            {formatNumber(Math.abs(kpi.delta))} %
          </span>
        ) : (
          <span className="kpi-delta kpi-flat">{kpi.detail}</span>
        )}
      </div>
      <p className="kpi-label">{kpi.label}</p>
      <p className="kpi-value">
        {formatNumber(kpi.value)}
        <span className="kpi-unit">{kpi.value === null ? '' : kpi.unit}</span>
      </p>
      <div className="kpi-foot">
        <Sparkline
          values={kpi.spark}
          color={`var(--kpi-${kpi.tone})`}
          label={`Tendance de ${kpi.label.toLowerCase()}`}
        />
        <span className="kpi-context">{kpi.delta !== null ? kpi.deltaLabel : kpi.detail}</span>
      </div>
    </article>
  );
}

function StatusBadge({ tone, children }: { tone: 'ok' | 'warn' | 'down' | 'waiting' | 'info'; children: string }): JSX.Element {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

function QuickActions(): JSX.Element {
  const actions: { to: string; icon: IconName; label: string; description: string; tone: string }[] = [
    {
      to: '/previsions',
      icon: 'forecast',
      label: 'Consulter les prévisions',
      description: 'Horizons horaires et journaliers sur 7 jours.',
      tone: 'blue',
    },
    {
      to: '/historique',
      icon: 'temperature',
      label: 'Analyser les températures',
      description: 'Moyennes, extrêmes et moyennes mobiles ERA5.',
      tone: 'orange',
    },
    {
      to: '/#chart-precipitation',
      icon: 'precipitation',
      label: 'Visualiser les précipitations',
      description: 'Cumuls horaires et probabilités.',
      tone: 'violet',
    },
    {
      to: '/#map',
      icon: 'map',
      label: 'Comparer les localités',
      description: 'Changer de point de mesure en un clic.',
      tone: 'teal',
    },
    {
      to: '/historique',
      icon: 'history',
      label: 'Consulter les données historiques',
      description: 'Archive ERA5, agrégations et couverture.',
      tone: 'cyan',
    },
    {
      to: '/historique#exports',
      icon: 'report',
      label: 'Générer un rapport',
      description: 'Export CSV, JSON, PNG et rapport imprimable.',
      tone: 'amber',
    },
  ];

  return (
    <section className="quick-section" aria-labelledby="quick-heading">
      <div className="section-heading-row">
        <h2 id="quick-heading" className="section-title">
          Actions rapides
        </h2>
      </div>
      <div className="quick-grid">
        {actions.map((action) => (
          <Link key={action.label} to={action.to} className={`quick-card quick-${action.tone}`}>
            <span className="icon-chip" aria-hidden="true">
              <Icon name={action.icon} size={18} />
            </span>
            <span className="quick-body">
              <strong>{action.label}</strong>
              <small>{action.description}</small>
            </span>
            <span className="quick-arrow" aria-hidden="true">
              →
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function Dashboard(): JSX.Element {
  const { coordinates } = useCoordinates();
  const { state, refresh } = useWeather(coordinates);
  const health = useHealth();
  const { data, loading, error, stale } = state;

  const today = data?.daily[0];
  const precipUnit = data?.units.daily['precipitation_sum'] ?? 'mm';
  const weekTemps = data
    ? data.daily
        .flatMap((day) => [day.temperatureMin, day.temperatureMax])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
    : [];
  const weekMin = weekTemps.length ? Math.min(...weekTemps) : null;
  const weekMax = weekTemps.length ? Math.max(...weekTemps) : null;

  // Les graphiques horaires partent de l'heure courante renvoyée par l'API.
  const nowRef = data?.current?.time ?? new Date().toISOString().slice(0, 16);
  const upcomingAll = data ? data.hourly.filter((hour) => hour.time >= nowRef) : [];
  const hourlyTempUnit = data?.units.hourly['temperature_2m'] ?? '°C';
  const hourlyPrecipUnit = data?.units.hourly['precipitation'] ?? 'mm';
  const hourlyHumidityUnit = data?.units.hourly['relative_humidity_2m'] ?? '%';
  const hourlyWindUnit = data?.units.hourly['wind_speed_10m'] ?? 'km/h';
  const dailyTempUnit = data?.units.daily['temperature_2m_max'] ?? '°C';

  const [horizon, setHorizon] = useState<Horizon>('48h');
  const [variable, setVariable] = useState<VariableFocus>('all');
  const horizonInfo = HORIZONS.find((item) => item.id === horizon) ?? HORIZONS[1]!;
  const upcoming = upcomingAll.slice(0, horizonInfo.hours);

  const tempBins = buildHistogram(
    upcoming.map((hour) => hour.temperature),
    8,
    0,
  );
  const dailyRows = (data?.daily ?? []).map((day) => ({
    date: day.date,
    label: `${formatFRWeekday(day.date).slice(0, 3)} ${day.date.slice(8, 10)}`,
    min: day.temperatureMin,
    max: day.temperatureMax,
    mean: day.temperatureMean,
    range:
      day.temperatureMin !== null && day.temperatureMax !== null
        ? Math.max(day.temperatureMax - day.temperatureMin, 0)
        : null,
  }));

  const dailyMeans = (data?.daily ?? []).map((day) => day.temperatureMean);
  const dailyMaxima = (data?.daily ?? []).map((day) => day.temperatureMax);
  const dailyMinima = (data?.daily ?? []).map((day) => day.temperatureMin);
  const dailyPrecip = (data?.daily ?? []).map((day) => day.precipitationSum);

  const weekMean = meanOf(dailyMeans);
  const weekMeanMax = meanOf(dailyMaxima);
  const weekMeanMin = meanOf(dailyMinima);
  const periodMax = finiteValues(dailyMaxima).length ? Math.max(...finiteValues(dailyMaxima)) : null;
  const periodMin = finiteValues(dailyMinima).length ? Math.min(...finiteValues(dailyMinima)) : null;
  const precipTotal = sumOf(dailyPrecip);
  const precipComplete =
    (data?.daily.length ?? 0) > 0 && (data?.daily ?? []).every((day) => day.precipitationSum !== null);
  const wetDays = (data?.daily ?? []).filter(
    (day) => typeof day.precipitationSum === 'number' && day.precipitationSum >= 1,
  ).length;

  const window24 = upcomingAll.slice(0, 24);
  const window24to48 = upcomingAll.slice(24, 48);
  const humidityMean = meanOf(upcoming.map((hour) => hour.humidity));
  const windMean = meanOf(upcoming.map((hour) => hour.windSpeed));
  const humidityNext = meanOf(window24.map((hour) => hour.humidity));
  const humidityFollowing = meanOf(window24to48.map((hour) => hour.humidity));
  const windNext = meanOf(window24.map((hour) => hour.windSpeed));
  const windFollowing = meanOf(window24to48.map((hour) => hour.windSpeed));

  const kpis: KpiDefinition[] = [
    {
      id: 'temp-mean',
      group: 'temperature',
      label: 'Température moyenne',
      value: weekMean,
      unit: dailyTempUnit,
      icon: 'temperature',
      tone: 'blue',
      spark: dailyMeans,
      detail: 'moyenne 7 jours',
      delta: percentDelta(today?.temperatureMean ?? null, weekMean),
      deltaLabel: 'vs moyenne 7 j',
    },
    {
      id: 'temp-max',
      group: 'temperature',
      label: 'Température maximale',
      value: periodMax,
      unit: dailyTempUnit,
      icon: 'arrowUp',
      tone: 'orange',
      spark: dailyMaxima,
      detail: 'maximum de la période',
      delta: percentDelta(today?.temperatureMax ?? null, weekMeanMax),
      deltaLabel: 'jour J vs moyenne',
    },
    {
      id: 'temp-min',
      group: 'temperature',
      label: 'Température minimale',
      value: periodMin,
      unit: dailyTempUnit,
      icon: 'arrowDown',
      tone: 'cyan',
      spark: dailyMinima,
      detail: 'minimum de la période',
      delta: percentDelta(today?.temperatureMin ?? null, weekMeanMin),
      deltaLabel: 'jour J vs moyenne',
    },
    {
      id: 'precip',
      group: 'precipitation',
      label: 'Précipitations totales',
      value: precipTotal,
      unit: precipUnit,
      icon: 'precipitation',
      tone: 'violet',
      spark: dailyPrecip,
      detail: precipComplete ? `${wetDays} jour(s) ≥ 1 mm` : 'cumul partiel',
      delta: null,
      deltaLabel: '',
    },
    {
      id: 'humidity',
      group: 'humidity',
      label: 'Humidité moyenne',
      value: humidityMean,
      unit: hourlyHumidityUnit,
      icon: 'humidity',
      tone: 'teal',
      spark: upcoming.filter((_, index) => index % 3 === 0).map((hour) => hour.humidity),
      detail: 'moyenne de la période',
      delta: percentDelta(humidityNext, humidityFollowing),
      deltaLabel: '24 h vs 24–48 h',
    },
    {
      id: 'wind',
      group: 'wind',
      label: 'Vitesse moyenne du vent',
      value: windMean,
      unit: hourlyWindUnit,
      icon: 'wind',
      tone: 'amber',
      spark: upcoming.filter((_, index) => index % 3 === 0).map((hour) => hour.windSpeed),
      detail: 'moyenne de la période',
      delta: percentDelta(windNext, windFollowing),
      deltaLabel: '24 h vs 24–48 h',
    },
  ];

  const visibleKpis = kpis.filter((kpi) => variable === 'all' || kpi.group === variable);
  const hourlyCards = upcoming.filter((_, index) => index % 3 === 0).slice(0, 8);
  const showTemperature = variable === 'all' || variable === 'temperature';
  const showPrecipitation = variable === 'all' || variable === 'precipitation';
  const showHumidity = variable === 'all' || variable === 'humidity';
  const showWind = variable === 'all' || variable === 'wind';

  const lastUpdate = data ? formatUtcInOffset(data.fetchedAt, data.utcOffsetSeconds) : MISSING_VALUE;
  const apiLabel =
    health.status === 'online' ? 'En ligne' : health.status === 'offline' ? 'Injoignable' : 'Vérification…';
  const apiTone = health.status === 'online' ? 'ok' : health.status === 'offline' ? 'down' : 'waiting';
  const forecastTone = error ? (stale ? 'warn' : 'down') : 'ok';
  const forecastLabel = error ? (stale ? 'Données conservées' : 'Indisponible') : 'À jour';

  if (loading && !data) {
    return <Loading label="Chargement des conditions actuelles…" />;
  }

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        intro={
          data
            ? `${localityName(coordinates)} · ${coordinates.latitude.toFixed(4)}, ${coordinates.longitude.toFixed(4)} · Fuseau : ${data.timezone} (${formatOffset(data.utcOffsetSeconds)})`
            : undefined
        }
        actions={
          <span className="live-chip">
            <span className="live-dot" aria-hidden="true" />
            Monitoring en temps réel
          </span>
        }
      />

      {stale && (
        <div className="stale-banner" role="status">
          ⚠ Les données affichées sont celles de la dernière récupération réussie.
        </div>
      )}

      {error && (
        <ErrorMessage
          message={stale ? "Echec de l'actualisation" : 'Donnees non chargees'}
          reason={error}
          onRetry={refresh}
          variant={stale ? 'warning' : 'error'}
        />
      )}

      {!data && !error && (
        <EmptyState title="Données non chargées">
          <p>Vérifiez que l'API est démarrée puis cliquez sur Actualiser.</p>
        </EmptyState>
      )}

      {data && (
        <>
          {/* Conditions actuelles */}
          <section id="conditions" aria-labelledby="current-heading">
            <div className="section-heading-row">
              <h2 id="current-heading" className="section-title">
                Conditions actuelles
              </h2>
              {data.current && (
                <p className="section-meta">
                  validité : {data.current.time} · durée : {formatDuration(data.current.intervalSeconds)} · récupéré le{' '}
                  {formatUtcInOffset(data.fetchedAt, data.utcOffsetSeconds)}
                </p>
              )}
            </div>

            <div className="hero">
              <div className="hero-bg" aria-hidden="true" />
              <div className="hero-overlay" aria-hidden="true" />

              <div className="hero-content">
                <div className="hero-locality">
                  <Icon name="map" size={16} />
                  <span>{localityName(coordinates)}</span>
                  <span className="hero-coords">
                    {coordinates.latitude.toFixed(4)}, {coordinates.longitude.toFixed(4)}
                  </span>
                </div>

                <div className="hero-main">
                  <span className="hero-icon" aria-hidden="true">
                    {weatherGlyph(data.current?.weatherCode)}
                  </span>
                  <div>
                    <p className="hero-temp">
                      {withUnit(data.current?.temperature, data.units.current['temperature_2m'] ?? '°C')}
                    </p>
                    <p className="hero-desc">{describeWeatherCode(data.current?.weatherCode)}</p>
                    <p className="hero-sub">
                      Ressenti{' '}
                      {withUnit(
                        data.current?.apparentTemperature,
                        data.units.current['apparent_temperature'] ?? '°C',
                      )}{' '}
                      · Code WMO {data.current?.weatherCode ?? MISSING_VALUE} · observation{' '}
                      {data.current?.time ?? MISSING_VALUE}
                    </p>
                  </div>
                </div>

                <div className="hero-pills">
                  {today && (
                    <>
                      <span className="hero-pill">
                        <Icon name="sun" size={14} /> Aujourd’hui max {formatNumber(today.temperatureMax)}° / min{' '}
                        {formatNumber(today.temperatureMin)}°
                      </span>
                      <span className="hero-pill">
                        <Icon name="precipitation" size={14} /> Cumul {formatNumber(today.precipitationSum)}{' '}
                        {precipUnit}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="hero-metrics">
                <div className="metric">
                  <span className="metric-label">Ressenti</span>
                  <span className="metric-value">
                    {withUnit(
                      data.current?.apparentTemperature,
                      data.units.current['apparent_temperature'] ?? '°C',
                    )}
                  </span>
                  <span className="metric-detail">température perçue</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Humidité</span>
                  <span className="metric-value">
                    {withUnit(data.current?.humidity, data.units.current['relative_humidity_2m'] ?? '%', 0)}
                  </span>
                  <span className="metric-detail">humidité relative</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Vent</span>
                  <span className="metric-value">
                    {withUnit(data.current?.windSpeed, data.units.current['wind_speed_10m'] ?? 'km/h')}
                  </span>
                  <span className="metric-detail">vitesse à 10 m</span>
                </div>
                <div className="metric">
                  <span className="metric-label">Précipitations</span>
                  <span className="metric-value">
                    {withUnit(data.current?.precipitation, data.units.current['precipitation'] ?? 'mm')}
                  </span>
                  <span className="metric-detail">sur l’intervalle courant</span>
                </div>
              </div>
            </div>

            <CommandCenter data={data} />
          </section>

          {/* Indicateurs clés */}
          <section className="kpi-section" aria-labelledby="kpi-heading">
            <div className="section-heading-row">
              <h2 id="kpi-heading" className="section-title">
                Indicateurs clés
              </h2>
              <p className="section-meta">Période : 7 jours de prévision · variable : {VARIABLES.find((item) => item.id === variable)?.label}</p>
            </div>
            <div className="kpi-grid">
              {visibleKpis.map((kpi) => (
                <KpiCard key={kpi.id} kpi={kpi} />
              ))}
            </div>
          </section>

          {/* Aperçu des prévisions */}
          <section className="forecast-section" aria-labelledby="forecast-preview-heading">
            <div className="section-heading-row">
              <h2 id="forecast-preview-heading" className="section-title">
                Prévisions à court terme
              </h2>
              <p className="section-meta">
                Unités : {hourlyTempUnit} · {hourlyPrecipUnit} · {hourlyHumidityUnit} · {hourlyWindUnit}
              </p>
            </div>

            {hourlyCards.length > 0 && (
              <div className="forecast-strip" role="list" aria-label="Prévisions horaires">
                {hourlyCards.map((hour) => (
                  <article key={hour.time} className="forecast-card forecast-hour" role="listitem">
                    <span className="forecast-time">{formatFRHour(hour.time)}</span>
                    <span className="forecast-main">
                      {formatNumber(hour.temperature)}
                      <small>{hourlyTempUnit}</small>
                    </span>
                    <span className="forecast-row">
                      <Icon name="precipitation" size={13} /> {formatNumber(hour.precipitationProbability, 0)} %
                    </span>
                    <span className="forecast-row">
                      <Icon name="humidity" size={13} /> {formatNumber(hour.humidity, 0)} %
                    </span>
                    <span className="forecast-row">
                      <Icon name="wind" size={13} /> {formatNumber(hour.windSpeed)} {hourlyWindUnit}
                    </span>
                  </article>
                ))}
              </div>
            )}

            <div className="forecast-days">
              {data.daily.map((day, index) => (
                <article key={day.date} className={index === 0 ? 'forecast-card forecast-day is-today' : 'forecast-card forecast-day'}>
                  <span className="forecast-day-name">
                    {index === 0 ? "Aujourd’hui" : formatFRWeekday(day.date)}
                  </span>
                  <span className="forecast-date">{day.date.slice(8, 10)}/{day.date.slice(5, 7)}</span>
                  <span className="forecast-temps">
                    <strong>{formatNumber(day.temperatureMax)}°</strong>
                    <span>{formatNumber(day.temperatureMin)}°</span>
                  </span>
                  <span className="forecast-row">
                    <Icon name="precipitation" size={13} /> {formatNumber(day.precipitationSum)} {precipUnit}
                  </span>
                </article>
              ))}
            </div>
          </section>

          <ClimateIntelligence data={data} />

          <div className="dashboard-layout">
            <div className="dashboard-main">
              {/* Filtres */}
              <section className="filters-panel dashboard-filters" aria-label="Filtres du tableau de bord">
                <div className="filter-group">
                  <span className="filter-label">Horizon</span>
                  <div className="chip-row" role="group" aria-label="Horizon des graphiques">
                    {HORIZONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={horizon === option.id ? 'chip chip-active' : 'chip'}
                        aria-pressed={horizon === option.id}
                        onClick={() => setHorizon(option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="filter-group">
                  <span className="filter-label">Variable</span>
                  <div className="chip-row" role="group" aria-label="Variable affichée">
                    {VARIABLES.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        className={variable === option.id ? 'chip chip-active' : 'chip'}
                        aria-pressed={variable === option.id}
                        onClick={() => setVariable(option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="filter-summary">{upcoming.length} points horaires · {localityName(coordinates)}</p>
              </section>

              <div className="chart-grid">
                {showTemperature && upcoming.length > 0 && (
                  <ChartPanel
                    id="chart-temperature"
                    title={`Température — ${horizonInfo.suffix}`}
                    description={`Heures locales (${data.timezone}). Unité : ${hourlyTempUnit}.`}
                    ariaLabel="Courbe de température sur les prochaines heures"
                    altTable={
                      <table>
                        <thead>
                          <tr>
                            <th>Heure</th>
                            <th className="num">Temp.</th>
                            <th className="num">Humidité</th>
                            <th className="num">Vent</th>
                          </tr>
                        </thead>
                        <tbody>
                          {upcoming.map((hour) => (
                            <tr key={hour.time}>
                              <td>{formatFRHour(hour.time)}</td>
                              <td className="num">{formatNumber(hour.temperature)}</td>
                              <td className="num">{formatNumber(hour.humidity, 0)}</td>
                              <td className="num">{formatNumber(hour.windSpeed)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    }
                  >
                    <ResponsiveContainer width="100%" height={260}>
                      <AreaChart data={upcoming} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <AreaGradient id="grad-hourly-temp" color={CHART.temperature} />
                        <CartesianGrid {...chartGrid} />
                        <XAxis
                          dataKey="time"
                          tickFormatter={formatFRHour}
                          interval="preserveStartEnd"
                          {...chartAxis}
                        />
                        <YAxis unit={` ${hourlyTempUnit}`} width={56} domain={['auto', 'auto']} {...chartAxis} />
                        <Tooltip
                          content={<ChartTooltip labelFormatter={formatFRHour} />}
                          cursor={{ stroke: CHART.grid, strokeWidth: 1 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="temperature"
                          name="Température"
                          unit={` ${hourlyTempUnit}`}
                          stroke={CHART.temperature}
                          strokeWidth={2}
                          fill="url(#grad-hourly-temp)"
                          activeDot={{ r: 4, strokeWidth: 0 }}
                          connectNulls={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                )}

                {showPrecipitation && upcoming.some((hour) => hour.precipitation !== null) && (
                  <ChartPanel
                    id="chart-precipitation"
                    title={`Précipitations — ${horizonInfo.suffix}`}
                    description={`Cumul horaire (${hourlyPrecipUnit}) et probabilité de précipitation.`}
                    ariaLabel="Histogramme des précipitations sur les prochaines heures"
                  >
                    <ResponsiveContainer width="100%" height={260}>
                      <ComposedChart data={upcoming} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                        <BarGradient id="grad-hourly-precip" color={CHART.precip} />
                        <CartesianGrid {...chartGrid} />
                        <XAxis
                          dataKey="time"
                          tickFormatter={formatFRHour}
                          interval="preserveStartEnd"
                          {...chartAxis}
                        />
                        <YAxis
                          yAxisId="rain"
                          unit={` ${hourlyPrecipUnit}`}
                          width={52}
                          allowDecimals={false}
                          {...chartAxis}
                        />
                        <YAxis
                          yAxisId="prob"
                          orientation="right"
                          unit=" %"
                          width={44}
                          domain={[0, 100]}
                          {...chartAxis}
                        />
                        <Tooltip
                          content={<ChartTooltip labelFormatter={formatFRHour} />}
                          cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                        />
                        <Legend {...chartLegend} />
                        <Bar
                          yAxisId="rain"
                          dataKey="precipitation"
                          name={`Cumul (${hourlyPrecipUnit})`}
                          unit={` ${hourlyPrecipUnit}`}
                          fill="url(#grad-hourly-precip)"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={20}
                        />
                        <Line
                          yAxisId="prob"
                          type="monotone"
                          dataKey="precipitationProbability"
                          name="Probabilité"
                          unit=" %"
                          stroke={CHART.probability}
                          strokeWidth={1.5}
                          dot={false}
                          connectNulls={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                )}

                {showHumidity && upcoming.some((hour) => hour.humidity !== null) && (
                  <ChartPanel
                    id="chart-humidity"
                    title={`Humidité — ${horizonInfo.suffix}`}
                    description={`Humidité relative (${hourlyHumidityUnit}) heure par heure.`}
                    ariaLabel="Courbe d'humidité relative sur les prochaines heures"
                  >
                    <ResponsiveContainer width="100%" height={240}>
                      <AreaChart data={upcoming} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <AreaGradient id="grad-hourly-humidity" color={CHART.humidity} />
                        <CartesianGrid {...chartGrid} />
                        <XAxis
                          dataKey="time"
                          tickFormatter={formatFRHour}
                          interval="preserveStartEnd"
                          {...chartAxis}
                        />
                        <YAxis unit={` ${hourlyHumidityUnit}`} width={52} domain={[0, 100]} {...chartAxis} />
                        <Tooltip
                          content={<ChartTooltip labelFormatter={formatFRHour} />}
                          cursor={{ stroke: CHART.grid, strokeWidth: 1 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="humidity"
                          name="Humidité"
                          unit={` ${hourlyHumidityUnit}`}
                          stroke={CHART.humidity}
                          strokeWidth={2}
                          fill="url(#grad-hourly-humidity)"
                          activeDot={{ r: 4, strokeWidth: 0 }}
                          connectNulls={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                )}

                {showWind && upcoming.some((hour) => hour.windSpeed !== null) && (
                  <ChartPanel
                    id="chart-wind"
                    title={`Vent — ${horizonInfo.suffix}`}
                    description={`Vitesse moyenne à 10 m (${hourlyWindUnit}). La direction n'est pas fournie par l'API.`}
                    ariaLabel="Courbe de vitesse du vent sur les prochaines heures"
                  >
                    <ResponsiveContainer width="100%" height={240}>
                      <AreaChart data={upcoming} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <AreaGradient id="grad-hourly-wind" color={CHART.wind} />
                        <CartesianGrid {...chartGrid} />
                        <XAxis
                          dataKey="time"
                          tickFormatter={formatFRHour}
                          interval="preserveStartEnd"
                          {...chartAxis}
                        />
                        <YAxis unit={` ${hourlyWindUnit}`} width={56} domain={[0, 'auto']} {...chartAxis} />
                        <Tooltip
                          content={<ChartTooltip labelFormatter={formatFRHour} />}
                          cursor={{ stroke: CHART.grid, strokeWidth: 1 }}
                        />
                        <Area
                          type="monotone"
                          dataKey="windSpeed"
                          name="Vent"
                          unit={` ${hourlyWindUnit}`}
                          stroke={CHART.wind}
                          strokeWidth={2}
                          fill="url(#grad-hourly-wind)"
                          activeDot={{ r: 4, strokeWidth: 0 }}
                          connectNulls={false}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                )}

                {showTemperature && tempBins.length > 0 && (
                  <ChartPanel
                    title={`Distribution des températures — ${horizonInfo.suffix}`}
                    description="Nombre d’heures par classe de température (classes de largeur égale)."
                    ariaLabel="Histogramme de distribution des températures horaires"
                    altTable={
                      <table>
                        <thead>
                          <tr>
                            <th>Classe ({hourlyTempUnit})</th>
                            <th className="num">Heures</th>
                          </tr>
                        </thead>
                        <tbody>
                          {tempBins.map((bin) => (
                            <tr key={bin.key}>
                              <td>{bin.label}</td>
                              <td className="num">{formatNumber(bin.count, 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    }
                  >
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={tempBins} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                        <BarGradient id="grad-temp-hist" color={CHART.tempMean} />
                        <CartesianGrid {...chartGrid} />
                        <XAxis
                          dataKey="label"
                          interval={0}
                          tick={{ fontSize: 10, fill: CHART.axis }}
                          tickLine={false}
                          axisLine={false}
                        />
                        <YAxis width={40} allowDecimals={false} unit=" h" {...chartAxis} />
                        <Tooltip
                          content={<ChartTooltip labelFormatter={(label) => `${label} ${hourlyTempUnit}`} />}
                          cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                        />
                        <Bar
                          dataKey="count"
                          name="Heures"
                          unit=" h"
                          fill="url(#grad-temp-hist)"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={44}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </ChartPanel>
                )}
              </div>

              {/* Amplitude thermique 7 jours */}
              {showTemperature && dailyRows.length > 0 && (
                <ChartPanel
                  title="Amplitude thermique — 7 jours"
                  description={`Bande des minimales et maximales quotidiennes, avec la moyenne (${dailyTempUnit}).`}
                  ariaLabel="Amplitude des températures minimales et maximales sur sept jours"
                  altTable={
                    <table>
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th className="num">Min</th>
                          <th className="num">Moy.</th>
                          <th className="num">Max</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dailyRows.map((row) => (
                          <tr key={row.date}>
                            <td>{row.date}</td>
                            <td className="num">{formatNumber(row.min)}</td>
                            <td className="num">{formatNumber(row.mean)}</td>
                            <td className="num">{formatNumber(row.max)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  }
                >
                  <ResponsiveContainer width="100%" height={240}>
                    <ComposedChart data={dailyRows} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <AreaGradient id="grad-daily-range" color={CHART.tempMin} from={0.3} to={0.06} />
                      <CartesianGrid {...chartGrid} />
                      <XAxis dataKey="label" {...chartAxis} />
                      <YAxis
                        unit={` ${dailyTempUnit}`}
                        width={56}
                        domain={['dataMin - 2', 'dataMax + 2']}
                        {...chartAxis}
                      />
                      <Tooltip content={<DailyRangeTooltip />} cursor={{ stroke: CHART.grid }} />
                      <Area
                        type="monotone"
                        dataKey="min"
                        stackId="range"
                        stroke="none"
                        fill="transparent"
                        isAnimationActive={false}
                      />
                      <Area
                        type="monotone"
                        dataKey="range"
                        stackId="range"
                        stroke="none"
                        fill="url(#grad-daily-range)"
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="mean"
                        name="Moyenne"
                        unit={` ${dailyTempUnit}`}
                        stroke={CHART.tempMean}
                        strokeWidth={2}
                        dot={{ r: 3, strokeWidth: 0, fill: CHART.tempMean }}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </ChartPanel>
              )}

              {/* Tableau 7 jours — structure accessible conservée */}
              <section aria-labelledby="daily-heading">
                <h2 id="daily-heading" className="section-title">
                  Prévisions — 7 jours
                </h2>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Jour</th>
                        <th className="num">Moy. ({data.units.daily['temperature_2m_mean'] ?? '°C'})</th>
                        <th className="num">Max ({data.units.daily['temperature_2m_max'] ?? '°C'})</th>
                        <th className="num">Min ({data.units.daily['temperature_2m_min'] ?? '°C'})</th>
                        <th className="range-cell">Amplitude</th>
                        <th className="num">Préc. ({precipUnit})</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.daily.map((day, index) => {
                        const bar = rangeStyle(day.temperatureMin, day.temperatureMax, weekMin, weekMax);
                        return (
                          <tr key={day.date} className={index === 0 ? 'today' : undefined}>
                            <td>{day.date}</td>
                            <td style={{ textTransform: 'capitalize' }}>{formatFRWeekday(day.date)}</td>
                            <td className="num">{formatNumber(day.temperatureMean)}</td>
                            <td className="num temp-max">{formatNumber(day.temperatureMax)}</td>
                            <td className="num temp-min">{formatNumber(day.temperatureMin)}</td>
                            <td className="range-cell">
                              {bar ? (
                                <span
                                  className="range"
                                  role="img"
                                  aria-label={`${formatNumber(day.temperatureMin)}° à ${formatNumber(
                                    day.temperatureMax,
                                  )}°`}
                                >
                                  <span className="range-fill" style={bar} />
                                </span>
                              ) : (
                                <span className="missing">{MISSING_VALUE}</span>
                              )}
                            </td>
                            <td className={`num ${day.precipitationSum === null ? 'missing' : ''}`}>
                              {formatNumber(day.precipitationSum)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>

            {/* Panneau d'informations récentes */}
            <aside className="dashboard-aside">
              <section className="status-panel card" aria-labelledby="status-heading">
                <div className="panel-heading">
                  <div>
                    <h2 id="status-heading">Informations récentes</h2>
                    <p className="card-subtitle">État réel de la source et de la session.</p>
                  </div>
                  <span className="live-dot" aria-hidden="true" />
                </div>

                <dl className="status-list">
                  <div>
                    <dt>Dernière mise à jour</dt>
                    <dd>{lastUpdate}</dd>
                  </div>
                  <div>
                    <dt>Récupération serveur</dt>
                    <dd>{formatUtcInOffset(data.fetchedAt, data.utcOffsetSeconds)}</dd>
                  </div>
                  <div>
                    <dt>Validité conditions</dt>
                    <dd>{data.current?.time ?? MISSING_VALUE}</dd>
                  </div>
                  <div>
                    <dt>Observations disponibles</dt>
                    <dd>
                      {data.hourly.length} heures · {data.daily.length} jours
                    </dd>
                  </div>
                  <div>
                    <dt>Serveur API</dt>
                    <dd>
                      <StatusBadge tone={apiTone}>{apiLabel}</StatusBadge>
                    </dd>
                  </div>
                  <div>
                    <dt>Prévisions</dt>
                    <dd>
                      <StatusBadge tone={forecastTone}>{forecastLabel}</StatusBadge>
                    </dd>
                  </div>
                  <div>
                    <dt>Historique ERA5</dt>
                    <dd>
                      <StatusBadge tone="info">Analyses plus bas</StatusBadge>
                    </dd>
                  </div>
                  <div>
                    <dt>Base SQLite (ETL)</dt>
                    <dd>
                      <StatusBadge tone="info">Pipeline Dagster indépendant</StatusBadge>
                    </dd>
                  </div>
                </dl>

                {error ? (
                  <p className="status-error" role="status">
                    <strong>Erreur de traitement</strong>
                    <span>{error}</span>
                  </p>
                ) : (
                  <p className="status-ok" role="status">
                    <Icon name="shield" size={15} /> Aucune erreur de traitement signalée.
                  </p>
                )}

                <p className="panel-note">
                  Le dashboard ne lit que les données exposées par l'API : l'ETL Dagster et sa base SQLite restent
                  strictement séparés.
                </p>
              </section>
            </aside>
          </div>


          <QuickActions />

          <p className="page-disclaimer">
            Conditions issues de modèles météorologiques. Actualisation automatique selon la cadence choisie dans les
            paramètres lorsque la page est visible.
          </p>
        </>
      )}

      <DashboardAnalysis coordinates={coordinates} />
    </>
  );
}
