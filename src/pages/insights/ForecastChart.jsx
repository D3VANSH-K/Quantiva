import { useMemo } from 'react';

import { Layer } from '../../components/Layer';
import { useApp } from '../../context/data';
import { addDays, shortDay } from '../../lib/dates';
import { clamp } from '../../lib/format';
import { wobble } from '../../lib/layers';
import { useAnimated, usePhone, useSize, useWindowHeight } from '../../lib/motion';

const FOOT = 36;
const STEPS = [
  1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000, 500000, 1000000,
];
const BUCKET_DAYS = { day: 1, week: 7, month: 30, year: 365 };

function formatBucketLabel(key, gran) {
  if (gran === 'year') return key;
  if (gran === 'month') {
    const [y, m] = key.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    });
  }
  return shortDay(key);
}

/** Shows history & future forecast grouped by day, week, month, or year. */
export default function ForecastChart({ data }) {
  const { money } = useApp();
  const phone = usePhone();
  const [box, { width }] = useSize();
  const screen = useWindowHeight();
  const height = phone ? 250 : clamp(screen - 520, 260, 380);
  const { days, last_day: last, product, metric = 'units', granularity = 'day' } = data;
  const perBucket = BUCKET_DAYS[granularity] || 1;

  const history = useMemo(() => {
    const src = data.buckets?.length
      ? data.buckets
      : (data.history || []).map((v, i, arr) => ({
          key: addDays(last, i - arr.length + 1),
          value: v,
        }));
    const limit = phone ? (granularity === 'day' ? 21 : 12) : granularity === 'day' ? 56 : 24;
    return src.slice(-limit);
  }, [data.buckets, data.history, last, phone, granularity]);

  const values = history.map((b) => b.value);
  const futureBuckets = Math.max(1, Math.min(20, days / perBucket));
  const expectedPerBucket = (data.expected / days) * perBucket;
  const lowPerBucket = ((data.low ?? data.expected) / days) * perBucket;
  const highPerBucket = ((data.high ?? data.expected) / days) * perBucket;

  const goal = [futureBuckets, expectedPerBucket, lowPerBucket, highPerBucket, ...values];
  const from = goal.map((_, i) => (i ? 0 : futureBuckets));
  const [ahead, middle, low, high, ...sold] = useAnimated(goal, { ms: 600, from });

  const past = Math.max(1, values.length);
  const stepX = width / (past + ahead * (phone ? 0.5 : 1));
  const now = past * stepX;
  const floor = height - FOOT;
  const highest = Math.max(4, high, ...sold);
  const unit = (floor - 46) / highest;
  const step = STEPS.find((s) => highest / s <= 4) || STEPS[STEPS.length - 1];
  const levels = [1, 2, 3, 4].map((n) => n * step).filter((level) => level <= highest);
  const y = (value) => floor - value * unit;
  const edge = phone ? 20 : 44;

  const ground = sold
    .map((value, i) => {
      const x = i * stepX;
      const top = y(value) - 4;
      return `L${x + 1} ${top + wobble(x * 2) * 0.4}L${x + Math.max(1, stepX - 1)} ${top + wobble(x * 2 + 30) * 0.4}`;
    })
    .join('');

  const every = Math.max(1, Math.ceil(past / (phone ? 3 : 5)));
  const marks = history.map((_, i) => i).filter((i) => i % every === 0 && i < past - 1);
  const fmtRate = (n) =>
    metric === 'revenue' ? money.short(n) : Math.round(n).toLocaleString('en-GB');
  const speed = `about ${fmtRate(expectedPerBucket)} / ${granularity}`;
  const labelLeft = phone || width - now < 230;
  const speedY = Math.max(46, Math.min(floor - 12, y(middle) - 10));
  const colour = `var(--c${product?.style ?? 0})`;

  return (
    <div className="plot" ref={box} style={{ height }}>
      {width > 0 && (
        <svg
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`History by ${granularity}, then ${speed} expected`}
        >
          <rect className="rock-fill" y={floor} width={width} height={FOOT} />
          {!phone &&
            levels.map((level) => {
              const ly = y(level);
              // Skip level label if it sits right on top of the forecast speed label
              const hideNote = width - now > 120 && Math.abs(ly - 6 - speedY) < 20;
              return (
                <g key={level}>
                  <path className="grid-line" d={`M0 ${ly}H${width}`} />
                  {!hideNote && (
                    <text className="chart-note halo" x={width - edge} y={ly - 6} textAnchor="end">
                      {fmtRate(level)} / {granularity}
                    </text>
                  )}
                </g>
              );
            })}
          <Layer d={`M0 ${floor}${ground}L${now} ${floor}Z`} style={product?.style ?? 0} />

          <rect
            x={now}
            y={y(high)}
            width={Math.max(0, width - now)}
            height={Math.max(0, (high - low) * unit)}
            fill={colour}
            opacity="0.32"
          />
          <path className="range-line" d={`M${now} ${y(high)}H${width}`} stroke={colour} />
          <path className="range-line" d={`M${now} ${y(low)}H${width}`} stroke={colour} />
          <path className="guess-line" d={`M${now} ${y(middle)}H${width}`} />
          <path className="now-line" d={`M${now} 14V${floor}`} />
          <path className="now-mark" d={`M${now - 6} 8h12l-6 9z`} />
          <text
            className="chart-label"
            x={labelLeft ? now - 12 : now + 14}
            y="24"
            textAnchor={labelLeft ? 'end' : 'start'}
          >
            from here it&rsquo;s a guess
          </text>
          {!phone && (
            <text
              className="chart-label halo"
              x={labelLeft ? now - 12 : now + 14}
              y={speedY}
              textAnchor={labelLeft ? 'end' : 'start'}
            >
              {speed}
            </text>
          )}

          {marks.map((i) => (
            <text key={i} className="rock-note" x={i * stepX + 4} y={floor + 24}>
              {formatBucketLabel(history[i].key, granularity)}
            </text>
          ))}
          <text className="rock-note" x={now + (phone ? 6 : 14)} y={floor + 24}>
            {shortDay(addDays(last, 1))}
          </text>
          {!phone && width - now > 180 && (
            <text className="rock-note" x={width - edge} y={floor + 24} textAnchor="end">
              {shortDay(addDays(last, days))}
            </text>
          )}
        </svg>
      )}
    </div>
  );
}
