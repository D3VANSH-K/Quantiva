import { useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { LoadFailed, Title } from '../components/Page';
import RollingNumber from '../components/RollingNumber';
import { useApp, useData } from '../context/data';
import { addDays, fullDay, monthName, shortDay } from '../lib/dates';
import { clamp, count, sum } from '../lib/format';
import { ground, overviewHeight } from '../lib/ground';
import { usePhone, useWindowHeight, useWindowWidth } from '../lib/motion';
import { usePanels } from '../panels/usePanels';

let seenBefore = false; // the bars only grow the first time

export default function Overview() {
  const { data, error } = useData('/overview');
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
        <p>Import a file and your shop builds up from here.</p>
        {isManager && (
          <Link className="btn-main" to="/settings/data">
            Import a file
          </Link>
        )}
      </div>
    </div>
  );
}

function Sales({ data }) {
  const { money, shop } = useApp();
  const height = overviewHeight(useWindowHeight());
  const headline = useRef(null);
  const months = data.months;
  const best = months.reduce((a, b) => (b.sales > a.sales ? b : a));
  const latest = months.at(-1);

  return (
    <Weeks data={data} height={height} headline={headline}>
      <div className="headline arrive" ref={headline}>
        <h1 tabIndex={-1}>
          <RollingNumber value={data.total} format={money.rough} />
          <br />
          since {monthName(`${months[0].month}-01`)}.
        </h1>
        <p>
          {best !== latest && (
            <span className="wide-only">{monthName(`${best.month}-01`)} laid down the most. </span>
          )}
          {monthName(`${latest.month}-01`)} has added {money.rough(latest.sales)} so far.
        </p>
        {shop.is_sample && (
          <p className="headline-note">
            Demo retail sales history, up to {fullDay(shop.today)}.
          </p>
        )}
      </div>
    </Weeks>
  );
}

/** The sky over the ground. Point at a week or a layer to read it. */
function Weeks({ data, height, headline, children }) {
  const { money } = useApp();
  const phone = usePhone();
  const width = useWindowWidth();
  const navigate = useNavigate();
  const { data: products } = useData('/products');
  const area = useRef(null);
  const line = useRef(null);
  const [point, setPoint] = useState(null); // { week, layer }

  const layers = data.layers.map((layer) => layer.weeks.slice(phone ? -13 : 0));
  const weeks = layers[0].length;
  const totals = layers[0].map((_, i) => sum(layers.map((layer) => layer[i])));
  // Start on the best week, but not on one that sits under the headline.
  const free = phone ? 0 : Math.ceil(weeks * 0.45);
  const best = totals.indexOf(Math.max(...totals.slice(free)), free);
  const week = Math.min(point?.week ?? best, weeks - 1);
  const layer = point?.layer ?? null;
  const starts = addDays(data.last_day, (week - weeks + 1) * 7 - 6);
  const value = money.whole(layer === null ? totals[week] : layers[layer][week]);
  const day = `week of ${shortDay(starts)}`;

  useLayoutEffect(() => {
    // The line stops under the headline when it would run through it.
    const box = area.current.getBoundingClientRect();
    const words = headline.current.getBoundingClientRect();
    const x = Math.min((week / (weeks - 1)) * box.width, box.width - 1);
    const blocked = phone || x < words.right - box.left + 30;
    line.current.firstChild.classList.toggle('boxed', blocked && !phone);
    line.current.style.transform = `translateX(${x}px)`;
    line.current.style.height = `${box.height - (blocked ? words.bottom - box.top + 16 : 0)}px`;
  }, [week, weeks, phone, width, height, headline, data]);

  useLayoutEffect(() => ground.highlight(layer), [layer]);

  const read = (event) => {
    const box = area.current.getBoundingClientRect();
    const at = clamp(
      Math.round(((event.clientX - box.left) / box.width) * (weeks - 1)),
      0,
      weeks - 1,
    );
    return { week: at, layer: ground.layerAt(at, event.clientY + scrollY) };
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
      aria-label="Sales by week"
      aria-valuemin={0}
      aria-valuemax={weeks - 1}
      aria-valuenow={week}
      aria-valuetext={`Week of ${shortDay(starts)}, ${value}`}
      onPointerMove={(event) => setPoint(read(event))}
      onPointerLeave={() => setPoint(null)}
      onClick={openLayer}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
        if (!step) return;
        event.preventDefault();
        setPoint({ week: clamp(week + step, 0, weeks - 1), layer: null });
      }}
    >
      {children}
      <div className="core" ref={line}>
        <div className={`tip ${week < weeks * 0.45 ? 'to-left' : ''}`}>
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
