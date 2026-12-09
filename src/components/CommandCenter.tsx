import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { formatFRHour, formatFRWeekday } from '../../shared/dates.js';
import type { ForecastPayload, HourlyPoint } from '../../shared/types.js';
import { describeWeatherCode, weatherGlyph } from '../../shared/weatherCodes.js';
import { COORDINATE_PRESETS, localityName, useCoordinates } from '../coordinates.js';
import { buildWeatherSignals } from '../lib/climateInsights.js';
import { formatNumber, formatUtcInOffset, withUnit } from '../lib/format.js';
import { Icon, type IconName } from './icons.js';

type LayerId = 'temperature' | 'humidity' | 'wind' | 'precipitation';

interface LayerDefinition {
  id: LayerId;
  label: string;
  unit: string;
  color: string;
  icon: IconName;
  read: (hour: HourlyPoint) => number | null;
}

const LAYERS: LayerDefinition[] = [
  { id: 'temperature', label: 'Température', unit: '°C', color: '#168BFF', icon: 'temperature', read: (hour) => hour.temperature },
  { id: 'humidity', label: 'Humidité', unit: '%', color: '#00E5B0', icon: 'humidity', read: (hour) => hour.humidity },
  { id: 'wind', label: 'Vent', unit: 'km/h', color: '#A855F7', icon: 'wind', read: (hour) => hour.windSpeed },
  {
    id: 'precipitation',
    label: 'Précipitations',
    unit: 'mm',
    color: '#00D9FF',
    icon: 'precipitation',
    read: (hour) => hour.precipitation,
  },
];

const MAP_BOUNDS = { latMin: -25.8, latMax: -11.3, lonMin: 42.6, lonMax: 50.8 };

/** Contour simplifié de Madagascar, dessiné dans le repère lon/lat de la carte. */
const OUTLINE: [number, number][] = [
  [49.4, -12.3],
  [50.1, -14.1],
  [50.0, -15.6],
  [49.6, -17.1],
  [49.1, -19.0],
  [48.4, -20.7],
  [47.6, -22.4],
  [47.0, -23.9],
  [46.4, -25.1],
  [45.2, -25.7],
  [43.9, -25.2],
  [43.5, -23.9],
  [43.3, -22.4],
  [43.7, -20.9],
  [44.3, -19.0],
  [44.1, -17.4],
  [44.8, -16.2],
  [45.6, -15.7],
  [46.6, -15.7],
  [47.4, -14.7],
  [48.0, -13.9],
  [48.6, -13.2],
  [49.1, -12.6],
];

function project(longitude: number, latitude: number): { x: number; y: number } {
  return {
    x: ((longitude - MAP_BOUNDS.lonMin) / (MAP_BOUNDS.lonMax - MAP_BOUNDS.lonMin)) * 100,
    y: ((MAP_BOUNDS.latMax - latitude) / (MAP_BOUNDS.latMax - MAP_BOUNDS.latMin)) * 100,
  };
}

const OUTLINE_PATH = `${OUTLINE.map(([longitude, latitude], index) => {
  const { x, y } = project(longitude, latitude);
  return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`;
}).join(' ')} Z`;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function displayValue(value: number | null | undefined, unit: string): string {
  return typeof value === 'number' && Number.isFinite(value) ? withUnit(value, unit, unit === '%' ? 0 : 1) : '—';
}

/** Anneau de jauge animé, sans dépendance graphique. */
function RingGauge({
  value,
  max,
  unit,
  label,
  color,
}: {
  value: number | null;
  max: number;
  unit: string;
  label: string;
  color: string;
}): JSX.Element {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const ratio = value === null ? 0 : clamp(value / max, 0, 1);
  const offset = circumference * (1 - ratio);
  const style = {
    '--gauge-circ': `${circumference.toFixed(2)}`,
    '--gauge-offset': `${offset.toFixed(2)}`,
  } as CSSProperties;

  return (
    <div className="ring-gauge">
      <svg viewBox="0 0 64 64" role="img" aria-label={`${label} : ${displayValue(value, unit)}`}>
        <circle className="ring-gauge-track" cx="32" cy="32" r={radius} />
        <circle
          className="ring-gauge-fill"
          cx="32"
          cy="32"
          r={radius}
          stroke={color}
          style={style}
        />
      </svg>
      <span className="ring-gauge-center">
        <strong>{displayValue(value, unit).replace(` ${unit}`, '')}</strong>
        <small>{unit}</small>
      </span>
      <span className="ring-gauge-label">{label}</span>
    </div>
  );
}

function Timeline({
  hours,
  index,
  onChange,
}: {
  hours: HourlyPoint[];
  index: number;
  onChange: (next: number) => void;
}): JSX.Element {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const max = Math.max(hours.length - 1, 0);
  const current = hours[index];

  useEffect(() => {
    if (!playing || hours.length < 2) return;
    const timer = window.setInterval(() => {
      onChange((index + 1) % hours.length);
    }, Math.round(1100 / speed));
    return () => window.clearInterval(timer);
  }, [playing, speed, hours.length, index, onChange]);

  return (
    <div className="timeline" role="group" aria-label="Timeline des prévisions horaires">
      <div className="timeline-controls">
        <button
          type="button"
          className="icon-button timeline-skip"
          aria-label="Heure précédente"
          disabled={max === 0}
          onClick={() => onChange(index <= 0 ? max : index - 1)}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <button
          type="button"
          className="timeline-play"
          aria-label={playing ? 'Pause' : 'Lecture'}
          aria-pressed={playing}
          disabled={max === 0}
          onClick={() => setPlaying((value) => !value)}
        >
          <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
        </button>
        <button
          type="button"
          className="icon-button timeline-skip"
          aria-label="Heure suivante"
          disabled={max === 0}
          onClick={() => onChange(index >= max ? 0 : index + 1)}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>

      <input
        type="range"
        className="timeline-range"
        min={0}
        max={max}
        step={1}
        value={index}
        disabled={max === 0}
        aria-label="Heure sélectionnée"
        onChange={(event) => onChange(Number(event.target.value))}
      />

      <span className="timeline-value">
        <Icon name="clock" size={14} />
        {current ? current.time.replace('T', ' · ') : '—'}
      </span>

      <label className="timeline-speed">
        <span>Vitesse</span>
        <select
          value={speed}
          aria-label="Vitesse de lecture"
          onChange={(event) => setSpeed(Number(event.target.value))}
        >
          <option value={0.5}>0,5×</option>
          <option value={1}>1×</option>
          <option value={2}>2×</option>
          <option value={4}>4×</option>
        </select>
      </label>
    </div>
  );
}

export function CommandCenter({ data }: { data: ForecastPayload }): JSX.Element {
  const { coordinates, setCoordinates } = useCoordinates();
  const [layerId, setLayerId] = useState<LayerId>('temperature');
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const activeName = localityName(coordinates);
  const layer = LAYERS.find((item) => item.id === layerId) ?? LAYERS[0]!;

  const nowRef = data.current?.time ?? data.hourly[0]?.time ?? '';
  const upcoming = useMemo(
    () => data.hourly.filter((hour) => hour.time >= nowRef).slice(0, 48),
    [data.hourly, nowRef],
  );
  const maxIndex = Math.max(upcoming.length - 1, 0);
  const safeIndex = clamp(index, 0, maxIndex);
  const selectedHour = upcoming[safeIndex] ?? null;
  const signals = useMemo(() => buildWeatherSignals(data), [data]);

  const series = upcoming
    .map((hour) => layer.read(hour))
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
  const layerMin = series.length ? Math.min(...series) : null;
  const layerMax = series.length ? Math.max(...series) : null;

  const activeValue = selectedHour ? layer.read(selectedHour) : null;
  const currentValue =
    layerId === 'precipitation'
      ? (data.current?.precipitation ?? null)
      : layerId === 'temperature'
        ? (data.current?.temperature ?? null)
        : layerId === 'humidity'
          ? (data.current?.humidity ?? null)
          : (data.current?.windSpeed ?? null);
  const displayedValue = activeValue ?? currentValue;

  const tempUnit = data.units.hourly['temperature_2m'] ?? '°C';
  const humidityUnit = data.units.hourly['relative_humidity_2m'] ?? '%';
  const windUnit = data.units.hourly['wind_speed_10m'] ?? 'km/h';
  const precipUnit = data.units.hourly['precipitation'] ?? 'mm';

  const hourlyCards = upcoming.filter((_, position) => position % 3 === 0).slice(0, 8);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    dragRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>): void {
    const start = dragRef.current;
    if (!start) return;
    setPan({
      x: start.panX + (event.clientX - start.x),
      y: start.panY + (event.clientY - start.y),
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>): void {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <section id="map" className="command-center" aria-labelledby="map-heading">
      <div className="command-head">
        <div>
          <p className="eyebrow">
            <Icon name="compass" size={13} /> Weather command deck
          </p>
          <h2 id="map-heading" className="section-title">
            Carte météorologique interactive
          </h2>
          <p className="card-subtitle">
            {COORDINATE_PRESETS.length} localités disponibles · couche calculée sur la série horaire de la localité active.
          </p>
        </div>
        <div className="command-head-status">
          <span className="live-chip">
            <span className="live-dot" aria-hidden="true" />
            {localityName(coordinates)}
          </span>
        </div>
      </div>

      <div className="command-grid">
        <div className="map-board">
          <div className="map-toolbar">
            <div className="layer-switch" role="group" aria-label="Couche météorologique">
              {LAYERS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={option.id === layerId ? 'layer-chip layer-chip-active' : 'layer-chip'}
                  aria-pressed={option.id === layerId}
                  onClick={() => setLayerId(option.id)}
                >
                  <Icon name={option.icon} size={14} />
                  {option.label}
                </button>
              ))}
            </div>
            <div className="map-zoomers" role="group" aria-label="Zoom de la carte">
              <button
                type="button"
                className="icon-button"
                aria-label="Zoom avant"
                onClick={() => setZoom((value) => clamp(value + 0.25, 1, 2.5))}
              >
                +
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Zoom arrière"
                onClick={() => setZoom((value) => clamp(value - 0.25, 1, 2.5))}
              >
                −
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Réinitialiser la carte"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
              >
                ⟲
              </button>
            </div>
          </div>

          <div
            className="geo-viewport"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={handlePointerUp}
            role="group"
            aria-label="Carte des localités de Madagascar, déplaçable et zoomable"
          >
            <div
              className="geo-stage"
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
            >
              <svg className="geo-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="geo-land" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="rgba(22, 139, 255, 0.32)" />
                    <stop offset="55%" stopColor="rgba(0, 217, 255, 0.16)" />
                    <stop offset="100%" stopColor="rgba(0, 229, 176, 0.1)" />
                  </linearGradient>
                  <linearGradient id="geo-edge" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#00D9FF" />
                    <stop offset="100%" stopColor="#00E5B0" />
                  </linearGradient>
                  <pattern id="geo-grid" width="6.25" height="6.25" patternUnits="userSpaceOnUse">
                    <path d="M 6.25 0 L 0 0 0 6.25" fill="none" stroke="rgba(148, 197, 255, 0.12)" strokeWidth="0.18" />
                  </pattern>
                </defs>
                <rect x="0" y="0" width="100" height="100" fill="url(#geo-grid)" />
                <path d={OUTLINE_PATH} fill="url(#geo-land)" stroke="url(#geo-edge)" strokeWidth="0.5" />
                <g className="geo-radar">
                  <circle cx="44" cy="55" r="16" />
                  <circle cx="44" cy="55" r="30" />
                  <circle cx="44" cy="55" r="44" />
                </g>
                <line className="geo-sweep" x1="44" y1="55" x2="44" y2="11" />
              </svg>

              <span className="geo-compass" aria-hidden="true">
                N
              </span>

              {COORDINATE_PRESETS.map((preset) => {
                const { x, y } = project(preset.longitude, preset.latitude);
                const active = preset.name === activeName;
                const value =
                  active && displayedValue !== null
                    ? `${formatNumber(displayedValue, layer.unit === '%' ? 0 : 1)} ${layer.unit}`
                    : null;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    className={active ? 'geo-node geo-node-active' : 'geo-node'}
                    style={
                      {
                        left: `${clamp(x, 4, 96)}%`,
                        top: `${clamp(y, 5, 95)}%`,
                        '--layer': layer.color,
                      } as CSSProperties
                    }
                    aria-pressed={active}
                    aria-label={`Afficher ${preset.name}`}
                    onClick={() => setCoordinates({ latitude: preset.latitude, longitude: preset.longitude })}
                  >
                    <span className="geo-pulse" aria-hidden="true" />
                    <span className="geo-dot" aria-hidden="true" />
                    <span className="geo-node-label">{preset.name}</span>
                    <span className="geo-node-tip" role="tooltip">
                      <strong>{preset.name}</strong>
                      <span>
                        {preset.latitude.toFixed(2)}, {preset.longitude.toFixed(2)}
                      </span>
                      {value ? (
                        <span className="geo-node-value">
                          {layer.label} · {value}
                        </span>
                      ) : (
                        <span>Cliquer pour charger ses données</span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="map-legend" aria-label={`Légende ${layer.label}`}>
              <span className="map-legend-label">{layer.label}</span>
              <span className="map-legend-scale" style={{ '--layer': layer.color } as CSSProperties}>
                <span className="map-legend-bar" />
              </span>
              <span className="map-legend-values">
                {layerMin === null ? '—' : formatNumber(layerMin, layer.unit === '%' ? 0 : 1)} →{' '}
                {layerMax === null ? '—' : formatNumber(layerMax, layer.unit === '%' ? 0 : 1)} {layer.unit}
              </span>
            </div>

            <span className="map-hint">Glisser pour déplacer · cliquer un point pour changer de localité</span>
          </div>

          <Timeline hours={upcoming} index={safeIndex} onChange={setIndex} />
        </div>

        <aside className="command-rail" aria-label="Prévisions et conditions">
          <div className="rail-head">
            <span className="rail-kicker">{safeIndex === 0 ? 'Conditions actuelles' : 'Aperçu horaire'}</span>
            <span className="badge badge-info">{safeIndex === 0 ? 'Live' : formatFRHour(selectedHour?.time ?? '')}</span>
          </div>

          <div className="rail-hero">
            <span className="rail-glyph" aria-hidden="true">
              {weatherGlyph(data.current?.weatherCode)}
            </span>
            <div>
              <p className="rail-temp">{displayValue(selectedHour?.temperature ?? data.current?.temperature, tempUnit)}</p>
              <p className="rail-desc">
                {safeIndex === 0 ? describeWeatherCode(data.current?.weatherCode) : 'Prévision horaire'}
              </p>
              <p className="rail-sub">
                Ressenti {displayValue(data.current?.apparentTemperature, tempUnit)} ·{' '}
                {selectedHour?.time.replace('T', ' ') ?? data.current?.time ?? '—'}
              </p>
            </div>
          </div>

          <div className="rail-gauges">
            <RingGauge
              value={selectedHour?.humidity ?? data.current?.humidity ?? null}
              max={100}
              unit={humidityUnit}
              label="Humidité"
              color="#00E5B0"
            />
            <RingGauge
              value={selectedHour?.windSpeed ?? data.current?.windSpeed ?? null}
              max={60}
              unit={windUnit}
              label="Vent"
              color="#A855F7"
            />
            <div className="rail-metrics">
              <span>
                <small>Pluie</small>
                <strong>{displayValue(selectedHour?.precipitation ?? data.current?.precipitation, precipUnit)}</strong>
              </span>
              <span>
                <small>Probabilité</small>
                <strong>{displayValue(selectedHour?.precipitationProbability, '%')}</strong>
              </span>
              <span>
                <small>Pression</small>
                <strong className="is-empty">non exposée</strong>
              </span>
            </div>
          </div>

          {hourlyCards.length > 0 && (
            <div className="rail-block">
              <div className="rail-block-head">
                <h3>Hourly forecast</h3>
                <span>48 h</span>
              </div>
              <div className="rail-hours" role="list" aria-label="Prévisions horaires">
                {hourlyCards.map((hour) => {
                  const position = upcoming.indexOf(hour);
                  return (
                    <button
                      key={hour.time}
                      type="button"
                      role="listitem"
                      className={position === safeIndex ? 'rail-hour rail-hour-active' : 'rail-hour'}
                      aria-pressed={position === safeIndex}
                      onClick={() => setIndex(position)}
                    >
                      <span>{formatFRHour(hour.time)}</span>
                      <strong>{formatNumber(hour.temperature)}°</strong>
                      <small>
                        <Icon name="precipitation" size={11} /> {formatNumber(hour.precipitationProbability, 0)} %
                      </small>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rail-block">
            <div className="rail-block-head">
              <h3>Daily forecast</h3>
              <span>{data.daily.length} jours</span>
            </div>
            <ul className="rail-days">
              {data.daily.map((day, position) => (
                <li key={day.date}>
                  <span className="rail-day-name">{position === 0 ? "Aujourd’hui" : formatFRWeekday(day.date)}</span>
                  <span className="rail-day-rain">
                    <Icon name="precipitation" size={12} /> {formatNumber(day.precipitationSum)} {precipUnit}
                  </span>
                  <span className="rail-day-temps">
                    <strong>{formatNumber(day.temperatureMax)}°</strong>
                    <span>{formatNumber(day.temperatureMin)}°</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rail-block rail-signals">
            <div className="rail-block-head">
              <h3>Weather alerts</h3>
              <span>règles internes</span>
            </div>
            <ul>
              {signals.slice(0, 3).map((signal) => (
                <li key={signal.id} className={`signal signal-${signal.severity}`}>
                  <span className="signal-title">{signal.title}</span>
                  <span className="signal-detail">{signal.detail}</span>
                </li>
              ))}
            </ul>
            <p className="rail-note">
              Signaux analytiques calculés sur les données chargées — aucune alerte officielle n’est émise.
            </p>
          </div>

          <p className="rail-note">
            Pression, UV, visibilité et couverture nuageuse ne figurent pas dans le contrat API actuel : elles ne sont pas
            affichées plutôt que simulées. Dernière récupération : {formatUtcInOffset(data.fetchedAt, data.utcOffsetSeconds)}.
          </p>
        </aside>
      </div>
    </section>
  );
}
