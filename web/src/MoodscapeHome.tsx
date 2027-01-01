/**
 * Home cards for the Moodscape dynamic theme: a compact weather/mood status
 * widget and a mood-history chart that spells out which signals currently
 * shape the recipe. Only rendered while the dynamic skin is active.
 */
import { useId, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Clock3,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Leaf,
  MoonStar,
  Smile,
  Sun,
  Timer,
} from 'lucide-react';
import { useDynamicStatus } from './dynamicVisuals';
import {
  DAY_TYPE_LABELS,
  MOOD_LABELS,
  PHASE_LABELS,
  SEASON_LABELS,
  TEMP_LABELS,
} from './dynamicCatalog';
import type { DynamicStatus } from './dynamicTheme';

function shortDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year || 2000, (month || 1) - 1, day || 1).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

function WeatherIcon({ status }: { status: DynamicStatus }) {
  const weather = status.factors.weather;
  const size = 22;
  if (weather === 'rain') return <CloudRain size={size} />;
  if (weather === 'storm') return <CloudLightning size={size} />;
  if (weather === 'snow') return <CloudSnow size={size} />;
  if (weather === 'fog') return <CloudFog size={size} />;
  if (weather === 'cloudy') return <CloudSun size={size} />;
  if (weather === 'clear') return status.factors.phase === 'night' ? <MoonStar size={size} /> : <Sun size={size} />;
  return <Cloud size={size} />;
}

const PLOT = { left: 22, right: 302, top: 18, bottom: 102 } as const;

function yForMood(mood: number): number {
  return PLOT.top + ((5 - mood) / 4) * (PLOT.bottom - PLOT.top);
}

function MoodHistoryChart({ status }: { status: DynamicStatus }) {
  const rawId = useId();
  const gradientId = `${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}-mood`;
  const points = status.moodHistory;
  const manual = status.moodSource === 'manual';
  const latest = points.length > 0 ? points[points.length - 1] : null;

  const plotted = useMemo(() => points.map((point, index) => ({
    ...point,
    x: points.length === 1
      ? 162
      : PLOT.left + (index / (points.length - 1)) * (PLOT.right - PLOT.left),
    y: yForMood(point.mood),
  })), [points]);

  const linePath = plotted.map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const areaPath = plotted.length > 1
    ? `${linePath} L ${plotted[plotted.length - 1].x.toFixed(1)} ${PLOT.bottom} L ${plotted[0].x.toFixed(1)} ${PLOT.bottom} Z`
    : '';
  const manualY = yForMood(status.mood);
  const summary = plotted.length > 0
    ? `Journal mood history with ${plotted.length} ${plotted.length === 1 ? 'check-in' : 'check-ins'}, from ${MOOD_LABELS[plotted[0].mood]} on ${shortDate(plotted[0].date)} to ${MOOD_LABELS[latest!.mood]} on ${shortDate(latest!.date)}.`
    : 'No journal mood history yet.';
  const ariaLabel = manual ? `${summary} Manual mood override: ${status.moodLabel}.` : summary;

  return (
    <div className="dynamic-mood-chart">
      <div className="dynamic-mood-chart-head">
        <h3>Journal mood history</h3>
        <span>{points.length > 0 ? `${points.length} recent ${points.length === 1 ? 'check-in' : 'check-ins'}` : 'No check-ins yet'}</span>
      </div>
      {plotted.length > 0 ? (
        <div className="dynamic-mood-svg-wrap">
          <svg viewBox="0 0 320 124" role="img" aria-label={ariaLabel} preserveAspectRatio="xMidYMid meet">
            <title>Journal mood history</title>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.24" />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {[1, 2, 3, 4, 5].map((mood) => (
              <g key={mood}>
                <line
                  x1={PLOT.left}
                  x2={PLOT.right}
                  y1={yForMood(mood)}
                  y2={yForMood(mood)}
                  stroke="var(--border)"
                  strokeWidth="1"
                  strokeDasharray={mood === 3 ? undefined : '2 5'}
                  opacity={mood === 3 ? 0.85 : 0.65}
                />
                <text
                  x={PLOT.left - 8}
                  y={yForMood(mood) + 3}
                  textAnchor="end"
                  fontSize="8"
                  fill="var(--muted)"
                >
                  {mood}
                </text>
              </g>
            ))}
            {manual && (
              <g>
                <line
                  x1={PLOT.left}
                  x2={PLOT.right}
                  y1={manualY}
                  y2={manualY}
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <circle className="dynamic-mood-manual-point" cx={PLOT.right} cy={manualY} r="3" fill="var(--accent)" />
              </g>
            )}
            {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}
            {plotted.length > 1 && (
              <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            )}
            {plotted.map((point, index) => {
              const isLatest = index === plotted.length - 1;
              return (
                <circle
                  key={`${point.date}-${index}`}
                  className="dynamic-mood-point"
                  cx={point.x}
                  cy={point.y}
                  r={isLatest ? 4.4 : 3.2}
                  fill={isLatest ? 'var(--primary)' : 'var(--surface)'}
                  stroke="var(--primary)"
                  strokeWidth="1.8"
                />
              );
            })}
            {plotted.length === 1 ? (
              <text x="162" y="119" textAnchor="middle" fontSize="8.5" fill="var(--muted)">{shortDate(plotted[0].date)}</text>
            ) : (
              <>
                <text x={plotted[0].x} y="119" textAnchor="start" fontSize="8.5" fill="var(--muted)">{shortDate(plotted[0].date)}</text>
                <text x={plotted[plotted.length - 1].x} y="119" textAnchor="end" fontSize="8.5" fill="var(--muted)">{shortDate(plotted[plotted.length - 1].date)}</text>
              </>
            )}
          </svg>
        </div>
      ) : (
        <div className="dynamic-mood-empty">
          <p>No journal moods yet.</p>
          <span>Add a mood to a journal entry and its check-in will show up here.</span>
        </div>
      )}
      <div className="dynamic-mood-legend">
        {latest && (
          <span><i className="is-journal" aria-hidden="true" />Latest journal: {MOOD_LABELS[latest.mood]} · {shortDate(latest.date)}</span>
        )}
        {manual && (
          <span><i className="is-manual" aria-hidden="true" />Manual override: {status.moodLabel}</span>
        )}
      </div>
      <p className="dynamic-mood-note">
        {manual
          ? 'Your manual mood overrides the journal signal for the recipe, without changing the chart.'
          : points.length === 0
            ? 'Moodscape uses a steady default until a journal mood from the last seven days is available.'
            : 'The newest journal mood from the last seven days is used for the recipe. Older check-ins stay in the chart for context.'}
      </p>
    </div>
  );
}

export function MoodscapeHome() {
  const status = useDynamicStatus();
  const manual = status.moodSource === 'manual';
  const lockedLeft = Math.max(0, status.lockedUntil - Date.now());
  const minutesLeft = Math.ceil(lockedLeft / 60000);
  const locked = lockedLeft > 0;

  const phase = PHASE_LABELS[status.factors.phase];
  const season = SEASON_LABELS[status.factors.season];
  const dayType = DAY_TYPE_LABELS[status.factors.dayType];
  const tempLabel = TEMP_LABELS[status.factors.temp];
  const moodSource = manual
    ? 'Manual override'
    : status.moodSource === 'journal'
      ? 'Newest journal mood · last 7 days'
      : 'Default calm';
  const weatherDetail = [
    status.temperatureText || (status.factors.weather === 'unknown' ? tempLabel : ''),
    status.placeName,
  ].filter(Boolean).join(' · ') || 'Approximate location';

  return (
    <section className="dynamic-home-panel" aria-label="Moodscape weather, mood and theme signals">
      <article className="dynamic-home-status">
        <div className="dynamic-home-card-head">
          <span className="dynamic-kicker">Moodscape right now</span>
          <span className={`dynamic-home-hold ${locked ? 'is-locked' : 'is-ready'}`}>
            {locked ? `Holding · ${minutesLeft} min` : 'Hold ready'}
          </span>
        </div>
        <div className="dynamic-home-status-main">
          <span className="dynamic-home-weather-icon" aria-hidden="true">
            <WeatherIcon status={status} />
          </span>
          <div>
            <h2>{status.variantName}</h2>
            <p>{status.familyName} · {status.sceneLabel}</p>
          </div>
        </div>
        <dl className="dynamic-home-facts">
          <div>
            <dt>Weather</dt>
            <dd>{status.weatherLoading ? 'Updating…' : status.weatherLabel}</dd>
            <small>{status.weatherLoading ? 'Checking the sky outside…' : weatherDetail}</small>
          </div>
          <div>
            <dt>Mood</dt>
            <dd>{status.moodLabel}</dd>
            <small>{status.moodLoading ? 'Checking your journal…' : moodSource}</small>
          </div>
        </dl>
        <div className="dynamic-home-status-foot">
          <p>
            {locked
              ? `This recipe is held for ${minutesLeft} more ${minutesLeft === 1 ? 'minute' : 'minutes'}; it can change when the context shifts and the hold ends.`
              : 'The hold is ready. This recipe stays as long as it fits the moment.'}
          </p>
          <Link to="/settings" className="dynamic-home-link">
            Tune in Settings <ArrowUpRight size={13} />
          </Link>
        </div>
      </article>

      <article className="dynamic-home-signals">
        <div className="dynamic-home-card-head">
          <div>
            <span className="dynamic-kicker">Mood & signals</span>
            <h2>What shapes this theme</h2>
          </div>
        </div>
        <div className="dynamic-home-signals-body">
          <MoodHistoryChart status={status} />
          <ul className="dynamic-signal-list" aria-label="Signals shaping the current theme">
            <li>
              <Clock3 size={15} aria-hidden="true" />
              <span><small>Time of day</small><strong>{phase}</strong></span>
            </li>
            <li>
              <CloudSun size={15} aria-hidden="true" />
              <span><small>Weather</small><strong>{status.weatherLabel}</strong></span>
            </li>
            <li>
              <Smile size={15} aria-hidden="true" />
              <span><small>Mood</small><strong>{status.moodLabel}</strong></span>
            </li>
            <li>
              <Leaf size={15} aria-hidden="true" />
              <span><small>Season</small><strong>{season}</strong></span>
            </li>
            <li>
              <CalendarDays size={15} aria-hidden="true" />
              <span><small>Day</small><strong>{dayType}</strong></span>
            </li>
            <li>
              <Timer size={15} aria-hidden="true" />
              <span><small>Change hold</small><strong>{locked ? `Locked · ${minutesLeft} min` : 'Ready'}</strong></span>
            </li>
          </ul>
        </div>
      </article>
    </section>
  );
}
