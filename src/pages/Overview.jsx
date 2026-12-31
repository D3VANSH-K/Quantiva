import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import CalendarHeader from '../components/CalendarHeader';
import { useClose } from '../components/Panel';
import { Picker } from '../components/Menu';
import { LoadFailed, Title } from '../components/Page';
import RollingNumber from '../components/RollingNumber';
import { useApp, useData } from '../context/data';
import { useUi } from '../context/ui';
import {
  addDays,
  daysBetween,
  firstOfMonth,
  longDay,
  monthAndYear,
  monthDays,
  monthName,
  rangeText,
  shortDay,
} from '../lib/dates';
import { clamp, count, sum } from '../lib/format';
import { ground, overviewHeight } from '../lib/ground';
import { usePhone, useWindowHeight, useWindowWidth } from '../lib/motion';
import { usePanels } from '../panels/usePanels';

let seenBefore = false;
const GRANULARITIES = [
  { value: 'day', text: 'By day', min: 2, max: 60, note: '2 to 60 days' },
  { value: 'week', text: 'By week', min: 14, max: 365, note: '2 weeks to 1 year' },
  { value: 'month', text: 'By month', min: 32, max: 730, note: '2 to 24 months' },
  { value: 'year', text: 'By year', min: 365, max: 36500, note: 'at least 1 year (all available)' },
];

function labelFor(key, gran) {
  if (!key) return '';
  if (gran === 'day') return shortDay(key);
  if (gran === 'week') return `week of ${shortDay(key)}`;
  if (gran === 'month') return monthAndYear(`${key}-01`);
  return key;
}

export default function Overview() {
  const { overviewBy, overviewRange } = useApp();
  const qs = `by=${overviewBy}${overviewRange.start ? `&start=${overviewRange.start}` : ''}${overviewRange.end ? `&end=${overviewRange.end}` : ''}`;
  const { data, error } = useData(`/overview?${qs}`);
  if (!data) return error && <LoadFailed error={error} />;
  return (
    <>
      <Title>Overview</Title>
      {data.total ? <Sales data={data} /> : <BareGround />}
      <div className="rock">
        <Lists data={data} />
      </div>
    </>
  );
}

function BareGround() {
  const { isManager } = useApp();
  const height = overviewHeight(useWindowHeight());
  return (
    <div className="dig bare" style={{ height }}>
      <div className="headline arrive">
        <h1 tabIndex={-1}>
          Bare ground,
          <br />
          for now.
        </h1>
        <p>Import a CSV file and your shop builds up from here.</p>
        {isManager && (
          <Link className="btn-main" to="/settings/data">
            Import a file
          </Link>
        )}
      </div>
    </div>
  );
}

function presetsFor(gran, minDate, maxDate) {
  const clampStart = (d) => (d < minDate ? minDate : d);
  if (gran === 'day') {
    return [
      ['Last 7 days', clampStart(addDays(maxDate, -6)), maxDate],
      ['Last 14 days', clampStart(addDays(maxDate, -13)), maxDate],
      ['Last 28 days', clampStart(addDays(maxDate, -27)), maxDate],
      ['Max 60 days', clampStart(addDays(maxDate, -59)), maxDate],
    ];
  }
  if (gran === 'week') {
    return [
      ['Last 12 weeks', clampStart(addDays(maxDate, -83)), maxDate],
      ['Last 25 weeks', clampStart(addDays(maxDate, -174)), maxDate],
      ['Last 12 months', clampStart(addDays(maxDate, -364)), maxDate],
    ];
  }
  if (gran === 'month') {
    return [
      ['Last 6 months', clampStart(addDays(maxDate, -182)), maxDate],
      ['Last 12 months', clampStart(addDays(maxDate, -364)), maxDate],
      ['Max 24 months', clampStart(addDays(maxDate, -729)), maxDate],
    ];
  }
  return [['All available years', minDate, maxDate]];
}

function RangePicker({ data, gran, range, onApply }) {
  const close = useClose();
  const rule = GRANULARITIES.find((g) => g.value === gran) || GRANULARITIES[1];
  const [start, setStart] = useState(range.start || data.first_day);
  const [end, setEnd] = useState(range.end || data.last_day);
  const [month, setMonth] = useState(firstOfMonth(range.end || data.last_day));
  const [err, setErr] = useState('');
  const { offset, days } = monthDays(month);
  const curRange = { start, end: end || start };

  const validateAndApply = (s, e) => {
    if (!s || !e) {
      setErr('Pick both a start and end date.');
      return;
    }
    const lo = s <= e ? s : e;
    const hi = s <= e ? e : s;
    const span = daysBetween(lo, hi) + 1;
    if (span < rule.min) {
      setErr(`Pick at least ${rule.note} for "${rule.text}".`);
      return;
    }
    if (span > rule.max) {
      setErr(
        `Maximum for "${rule.text}" is ${rule.note}. Switch to a wider view for longer ranges.`,
      );
      return;
    }
    onApply({ start: lo, end: hi });
    close();
  };

  const choose = (day) => {
    setErr('');
    if (!start || end) {
      setStart(day);
      setEnd('');
    } else if (day < start) {
      setStart(day);
      setEnd(start);
    } else {
      setEnd(day);
    }
  };

  const position = (day) => {
    if (!start || day < curRange.start || day > curRange.end) return '';
    return `in-range ${day === curRange.start ? 'range-start' : ''} ${day === curRange.end ? 'range-end' : ''}`;
  };

  const presets = presetsFor(gran, data.min_date, data.max_date);

  return (
    <div className="calendar">
      <div>
        {presets.map(([label, s, e]) => (
          <button
            key={label}
            type="button"
            className="option"
            onClick={() => {
              onApply({ start: s, end: e });
              close();
            }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="option"
          onClick={() => {
            onApply({ start: '', end: '' });
            close();
          }}
        >
          Default view
        </button>
      </div>
      <div className="calendar-month">
        <CalendarHeader
          month={month}
          minDate={data.min_date}
          maxDate={data.max_date}
          onChange={setMonth}
        />
        <div className="days">
          {[...'MTWTFSS'].map((letter, i) => (
            <i key={i}>{letter}</i>
          ))}
          {days.map((day, i) => (
            <button
              key={day}
              type="button"
              className={position(day)}
              style={i ? undefined : { gridColumnStart: offset + 1 }}
              aria-label={longDay(day)}
              aria-pressed={Boolean(position(day))}
              disabled={day < data.min_date || day > data.max_date}
              onClick={() => choose(day)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <p className="quiet" style={{ fontSize: 13, marginTop: 10 }}>
          {rule.text}: {rule.note}.
        </p>
        {err && (
          <p className="alert" style={{ fontSize: 13.5, marginTop: 6 }} role="alert">
            {err}
          </p>
        )}
        <div className="calendar-foot">
          <button
            type="button"
            className="quiet link-btn"
            onClick={() => {
              onApply({ start: '', end: '' });
              close();
            }}
          >
            Reset
          </button>
          <button
            type="button"
            className="btn-main"
            onClick={() => validateAndApply(curRange.start, curRange.end)}
          >
            Apply
          </button>
        </div>
      </div>
    </div>
  );
}

function Sales({ data }) {
  const { money, overviewBy, setOverviewBy, overviewRange, setOverviewRange } = useApp();
  const { openPanel } = useUi();
  const height = overviewHeight(useWindowHeight());
  const headline = useRef(null);
  const months = data.months;
  const best = months.length ? months.reduce((a, b) => (b.sales > a.sales ? b : a)) : null;
  const latest = months.at(-1);

  const pickGran = (event) => {
    event.stopPropagation();
    openPanel({
      kind: 'menu',
      label: 'Show by',
      anchor: event.currentTarget,
      content: (
        <Picker
          value={overviewBy}
          options={GRANULARITIES}
          onPick={(g) => {
            setOverviewBy(g);
            setOverviewRange({ start: '', end: '' });
          }}
        />
      ),
    });
  };
  const pickRange = (event) => {
    event.stopPropagation();
    openPanel({
      kind: 'menu',
      label: 'Pick dates',
      anchor: event.currentTarget,
      content: (
        <RangePicker
          data={data}
          gran={overviewBy}
          range={overviewRange}
          onApply={setOverviewRange}
        />
      ),
    });
  };

  const multiYear = data.first_day?.slice(0, 4) !== data.last_day?.slice(0, 4);
  const sinceLabel = months.length
    ? multiYear || overviewBy === 'year'
      ? `since ${monthAndYear(`${months[0].month}-01`)}.`
      : `since ${monthName(`${months[0].month}-01`)}.`
    : 'in this range.';
  return (
    <Weeks data={data} height={height} headline={headline}>
      <div className="headline arrive" ref={headline}>
        <h1 tabIndex={-1}>
          <RollingNumber value={data.total} format={money.rough} />
          <br />
          {sinceLabel}
        </h1>
        {latest && (
          <p>
            {best && best !== latest && (
              <span className="wide-only">
                {multiYear ? monthAndYear(`${best.month}-01`) : monthName(`${best.month}-01`)} laid
                down the most.{' '}
              </span>
            )}
            {multiYear ? monthAndYear(`${latest.month}-01`) : monthName(`${latest.month}-01`)} has
            added {money.rough(latest.sales)} so far.
          </p>
        )}
        <p className="headline-note" style={{ pointerEvents: 'auto' }}>
          Shown{' '}
          <button
            type="button"
            className="underlined"
            style={{ fontWeight: 600 }}
            onClick={pickGran}
          >
            by {overviewBy}
          </button>
          {' · '}
          <button
            type="button"
            className="underlined"
            style={{ fontWeight: 600 }}
            onClick={pickRange}
          >
            {rangeText(data.first_day, data.last_day)}
          </button>
        </p>
      </div>
    </Weeks>
  );
}

function Weeks({ data, height, headline, children }) {
  const { money, overviewBy } = useApp();
  const phone = usePhone();
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { data: products } = useData('/products');
  const area = useRef(null);
  const line = useRef(null);
  const [point, setPoint] = useState(null);

  const layers = data.layers.map((layer) =>
    layer.weeks.slice(phone && data.layers[0].weeks.length > 13 ? -13 : 0),
  );
  const rawLabels = data.labels || [];
  const labels = phone && rawLabels.length > 13 ? rawLabels.slice(-13) : rawLabels;
  const cols = layers[0].length;
  const totals = layers[0].map((_, i) => sum(layers.map((layer) => layer[i])));
  const free = phone ? 0 : Math.floor(cols * 0.45);
  const best = cols > free ? totals.indexOf(Math.max(...totals.slice(free)), free) : 0;
  const idx = Math.min(point?.idx ?? best, cols - 1);
  const layer = point?.layer ?? null;
  const value = money.whole(layer === null ? totals[idx] : layers[layer][idx]);
  const day = labelFor(labels[idx], overviewBy);

  useLayoutEffect(() => {
    const box = area.current.getBoundingClientRect();
    const words = headline.current.getBoundingClientRect();
    const x = cols > 1 ? Math.min((idx / (cols - 1)) * box.width, box.width - 1) : box.width / 2;
    const blocked = phone || x < words.right - box.left + 30;
    line.current.firstChild.classList.toggle('boxed', blocked && !phone);
    line.current.style.transform = `translateX(${x}px)`;
    line.current.style.height = `${box.height - (blocked ? words.bottom - box.top + 16 : 0)}px`;
  }, [idx, cols, phone, width, height, headline, data]);

  useLayoutEffect(() => ground.highlight(layer), [layer]);

  const read = (event) => {
    const box = area.current.getBoundingClientRect();
    const at = clamp(
      Math.round(((event.clientX - box.left) / box.width) * (cols - 1)),
      0,
      cols - 1,
    );
    return { idx: at, layer: ground.layerAt(at, event.clientY + scrollY) };
  };
  const openLayer = (event) => {
    if (event.nativeEvent.pointerType === 'touch') return;
    const style = read(event).layer;
    const ids = products?.categories.filter((c) => c.style === style).map((c) => c.id);
    if (ids?.length) navigate(`/products?category=${ids.join(',')}`);
  };

  return (
    <div
      className="dig"
      ref={area}
      style={{ height }}
      tabIndex={0}
      role="slider"
      aria-label={`Sales by ${overviewBy}`}
      aria-valuemin={0}
      aria-valuemax={cols - 1}
      aria-valuenow={idx}
      aria-valuetext={`${day}, ${value}`}
      onPointerMove={(event) => setPoint(read(event))}
      onPointerLeave={() => setPoint(null)}
      onClick={openLayer}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        setPoint({ idx: clamp(idx + step, 0, cols - 1), layer: null });
      }}
    >
      {children}
      {overviewBy === 'year' && labels.length > 0 && (
        <div className="axis-ticks" aria-hidden="true">
          {labels.map((lbl, i) => (
            <span key={`${lbl}-${i}`}>{lbl}</span>
          ))}
        </div>
      )}
      <div className="core" ref={line}>
        <div className={`tip ${idx < cols * 0.45 ? 'to-left' : ''}`}>
          {layer === null ? day : `${data.layers[layer].name}, ${day}`}
          <b>{value}</b>
        </div>
      </div>
    </div>
  );
}

function Lists({ data }) {
  const { money } = useApp();
  const panels = usePanels();
  const phone = usePhone();
  const [first] = useState(!seenBefore);
  seenBefore = true;

  if (!data.products) {
    return (
      <div className="two-lists">
        <p className="quiet">Low stock and best sellers will show up here.</p>
      </div>
    );
  }
  const since = data.months[0] && monthName(`${data.months[0].month}-01`);
  return (
    <div className={`two-lists ${first ? 'first-time' : ''}`}>
      <section>
        <h2>
          Running low<small>the mark is where you should reorder</small>
        </h2>
        <ul>
          {data.low.slice(0, phone ? 4 : 5).map((p, n) => (
            <li key={p.id}>
              <button className="bar-row" style={{ '--n': n }} onClick={() => panels.product(p.id)}>
                <span>{p.name}</span>
                <i>
                  <u style={{ width: `${Math.min(100, (p.stock / (p.minimum || 1)) * 50)}%` }} />
                </i>
                <span>
                  {count(p.stock)} of {count(p.minimum)}
                </span>
              </button>
            </li>
          ))}
          {!data.low.length && <li className="quiet">Nothing is low right now.</li>}
        </ul>
      </section>
      <section>
        <h2>Best sellers{since && <small>by sales since {since}</small>}</h2>
        <ul>
          {data.best.map((p, n) => (
            <li key={p.id}>
              <button className="bar-row" style={{ '--n': n }} onClick={() => panels.product(p.id)}>
                <span>{p.name}</span>
                <s style={{ width: `${(p.sales / data.best[0].sales) * 100}%` }} />
                <span>{money.short(p.sales)}</span>
              </button>
            </li>
          ))}
          {!data.best.length && <li className="quiet">Nothing sold yet.</li>}
        </ul>
      </section>
    </div>
  );
}
