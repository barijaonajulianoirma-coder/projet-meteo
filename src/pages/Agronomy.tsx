import { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatFRDate, formatFRWeekday } from '../../shared/dates.js';
import { useCoordinates } from '../coordinates.js';
import { useWeather } from '../hooks/useWeather.js';
import {
  CHART,
  ChartTooltip,
  chartAxis,
  chartGrid,
  chartLegend,
} from '../components/charts.js';
import {
  ChartPanel,
  EmptyState,
  ErrorMessage,
  IndicatorCard,
  Loading,
  PageHeader,
} from '../components/ui.js';
import { Icon } from '../components/icons.js';
import {
  CROPS,
  DEFAULT_CROP_ID,
  findCrop,
  buildAgronomyStudy,
  type AgronomyDay,
} from '../lib/agronomy.js';
import {
  PHASE_LABEL,
  calendarFor,
  monthLabel,
  nextSowingMonth,
  seasonPhase,
} from '../lib/cropCalendar.js';
import { formatLongDate, formatNumber, formatOffset } from '../lib/format.js';

const FROST_LABEL: Record<AgronomyDay['frost'], string> = {
  aucun: '—',
  risque: 'Risque',
  gel: 'Gel',
};

export function Agronomy(): JSX.Element {
  const { coordinates } = useCoordinates();
  const { state, refresh } = useWeather(coordinates);
  const { data, loading, error, stale } = state;
  const [cropId, setCropId] = useState(DEFAULT_CROP_ID);

  const crop = useMemo(() => findCrop(cropId), [cropId]);

  const study = useMemo(() => {
    if (!data) return null;
    return buildAgronomyStudy(data.daily, data.hourly, crop, {
      now: data.current?.time ?? data.hourly[0]?.time,
    });
  }, [data, crop]);

  const calendar = useMemo(() => calendarFor(crop.id), [crop.id]);
  // Mois local du lieu (heure du lieu, pas celle du navigateur).
  const currentMonth = data?.current?.time
    ? Number(data.current.time.slice(5, 7)) || new Date().getMonth() + 1
    : new Date().getMonth() + 1;

  const chartData = useMemo(() => {
    if (!study) return [];
    let cumulative = 0;
    return study.days.map((day) => {
      cumulative += day.gdd ?? 0;
      return {
        date: day.date,
        label: formatFRDate(day.date),
        gdd: day.gdd,
        cumulative: Math.round(cumulative * 10) / 10,
        precipitation: day.precipitation,
      };
    });
  }, [study]);

  if (loading && !data) {
    return <Loading label="Chargement de l'étude agronomique…" />;
  }

  return (
    <>
      <PageHeader
        title="Étude agronomique"
        intro={
          data
            ? `${coordinates.latitude.toFixed(4)}, ${coordinates.longitude.toFixed(4)} · Fuseau : ${data.timezone} (${formatOffset(data.utcOffsetSeconds)})`
            : undefined
        }
        actions={
          <span className="live-chip">
            <span className="live-dot" aria-hidden="true" />
            Prévisions Open-Meteo · 7 jours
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

      {data && study && (
        <>
          <section aria-labelledby="crop-heading">
            <div className="card-heading">
              <span className="icon-chip icon-chip-teal" aria-hidden="true">
                <Icon name="climate" size={18} />
              </span>
              <div>
                <h2 id="crop-heading">Culture suivie</h2>
                <p className="card-subtitle">
                  La température de base pilote le calcul des degrés-jours de croissance.
                </p>
              </div>
            </div>
            <div className="chip-row" role="group" aria-label="Culture">
              {CROPS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === crop.id ? 'chip chip-active' : 'chip'}
                  aria-pressed={item.id === crop.id}
                  onClick={() => setCropId(item.id)}
                >
                  {item.label} · {item.baseTemperature} °C
                </button>
              ))}
            </div>
          </section>

          <section aria-labelledby="agro-seasons-heading">
            <h2 id="agro-seasons-heading" className="section-title">
              Saisons de culture
            </h2>
            {calendar ? (
              <>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Saison</th>
                        <th>Semis / plantation</th>
                        <th>Récolte</th>
                        <th className="num">Cycle</th>
                        <th>Statut actuel</th>
                      </tr>
                    </thead>
                    <tbody>
                      {calendar.seasons.map((season) => {
                        const phase = seasonPhase(season, currentMonth);
                        const next = nextSowingMonth(season, currentMonth);
                        return (
                          <tr key={season.id}>
                            <td>
                              {season.label}
                              {season.note && <p className="indicator-detail">{season.note}</p>}
                            </td>
                            <td>{monthLabel(season.sowingMonths)}</td>
                            <td>{monthLabel(season.harvestMonths)}</td>
                            <td className="num">
                              {season.cycleDays[0]}–{season.cycleDays[1]} j
                            </td>
                            <td style={phase === 'hors-saison' ? undefined : { fontWeight: 600 }}>
                              {PHASE_LABEL[phase]}
                              {phase === 'hors-saison' && next !== null && ` · semis en ${monthLabel([next])}`}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {calendar.note && <p className="page-disclaimer">{calendar.note}</p>}
              </>
            ) : (
              <p className="settings-value">
                Aucun calendrier de référence documenté pour cette culture dans les Hauts de Madagascar.
              </p>
            )}
            <p className="page-disclaimer">
              Repères régionaux indicatifs : l'altitude, la variété et l'irrigation déplacent les fenêtres de
              deux à quatre semaines.
            </p>
          </section>

          <section aria-labelledby="agro-indicators-heading">
            <h2 id="agro-indicators-heading" className="section-title">
              Indicateurs — 7 prochains jours
            </h2>
            <div className="indicators-grid">
              <IndicatorCard
                label="Degrés-jours cumulés"
                value={`${formatNumber(study.gddTotal, 0)} °C·j`}
                detail={`${crop.label} · base ${crop.baseTemperature} °C`}
              />
              <IndicatorCard
                label="Pluie cumulée"
                value={`${formatNumber(study.precipitationTotal)} mm`}
                detail={`${study.dryDays} jour(s) sous 1 mm`}
              />
              <IndicatorCard
                label="Nuits gélives"
                value={formatNumber(study.frostDays, 0)}
                detail={
                  study.firstFrostDate
                    ? `Premier gel : ${formatLongDate(study.firstFrostDate)}`
                    : 'Aucun gel prévu'
                }
              />
              <IndicatorCard
                label="Risque de gel"
                value={formatNumber(study.riskDays, 0)}
                detail="Nuits entre 0 et 2 °C"
              />
              <IndicatorCard
                label="Heures à humidité élevée"
                value={`${formatNumber(study.humidHours, 0)} h`}
                detail="≥ 90 % entre 5 et 30 °C, favorables aux maladies fongiques"
              />
              <IndicatorCard
                label="Heures traitables"
                value={`${formatNumber(study.favourableHours, 0)} h`}
                detail="Vent ≤ 15 km/h, sans pluie, humidité ≤ 90 %"
              />
            </div>
          </section>

          <ChartPanel
            title="Degrés-jours cumulés et pluie"
            description={`Culture : ${crop.label} (base ${crop.baseTemperature} °C). Cumul des degrés-jours et précipitations journalières.`}
            ariaLabel="Courbe des degrés-jours cumulés et histogramme des précipitations"
          >
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid {...chartGrid} />
                <XAxis dataKey="label" tickFormatter={(value: string) => value.slice(0, 5)} {...chartAxis} />
                <YAxis yAxisId="gdd" width={48} unit=" °C·j" {...chartAxis} />
                <YAxis yAxisId="rain" orientation="right" width={48} unit=" mm" {...chartAxis} />
                <Legend {...chartLegend} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: CHART.grid, strokeWidth: 1 }} />
                <Bar
                  yAxisId="rain"
                  dataKey="precipitation"
                  name="Précipitations"
                  unit=" mm"
                  fill={CHART.precip}
                  opacity={0.5}
                  radius={[3, 3, 0, 0]}
                />
                <Line
                  yAxisId="gdd"
                  type="monotone"
                  dataKey="cumulative"
                  name="Degrés-jours cumulés"
                  unit=" °C·j"
                  stroke={CHART.probability}
                  strokeWidth={2}
                  dot={{ r: 2.5, strokeWidth: 0 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartPanel>

          <section aria-labelledby="agro-daily-heading">
            <h2 id="agro-daily-heading" className="section-title">
              Détail journalier
            </h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Jour</th>
                    <th className="num">Min (°C)</th>
                    <th className="num">Max (°C)</th>
                    <th className="num">Moy. (°C)</th>
                    <th className="num">Degrés-jours</th>
                    <th className="num">Pluie (mm)</th>
                    <th>Gel</th>
                  </tr>
                </thead>
                <tbody>
                  {study.days.map((day) => (
                    <tr key={day.date}>
                      <td>{day.date}</td>
                      <td>{formatFRWeekday(day.date)}</td>
                      <td className="num">{formatNumber(day.temperatureMin)}</td>
                      <td className="num">{formatNumber(day.temperatureMax)}</td>
                      <td className="num">{formatNumber(day.temperatureMean)}</td>
                      <td className="num">{formatNumber(day.gdd)}</td>
                      <td className="num">{formatNumber(day.precipitation)}</td>
                      <td
                        className="num"
                        style={day.frost === 'gel' ? { color: '#fca5a5', fontWeight: 600 } : undefined}
                      >
                        {FROST_LABEL[day.frost]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section aria-labelledby="agro-spray-heading">
            <h2 id="agro-spray-heading" className="section-title">
              Créneaux de traitement — 48 h
            </h2>
            {study.sprayWindows.length > 0 ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Début</th>
                      <th>Fin</th>
                      <th className="num">Durée</th>
                      <th className="num">Vent moyen (km/h)</th>
                      <th className="num">Temp. moyenne (°C)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {study.sprayWindows.map((window) => (
                      <tr key={window.start}>
                        <td>{window.start.replace('T', ' · ')}</td>
                        <td>{window.end.replace('T', ' · ')}</td>
                        <td className="num">{window.hours} h</td>
                        <td className="num">{formatNumber(window.averageWind)}</td>
                        <td className="num">{formatNumber(window.averageTemperature)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="Aucun créneau favorable dans les 48 h">
                <p>
                  Les conditions actuelles (vent, pluie ou humidité) ne permettent pas de pulvérisation
                  sereine sur les prochaines 48 heures.
                </p>
              </EmptyState>
            )}
          </section>

          <p className="page-disclaimer">
            Indicateurs dérivés de modèles météorologiques, à valeur d'aide à la décision : ils ne
            remplacent ni une observation de parcelle ni un conseil agronomique. Les degrés-jours
            utilisent la température moyenne journalière moins la température de base, sans plafond.
          </p>
        </>
      )}
    </>
  );
}
