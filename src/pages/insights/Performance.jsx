import { useMemo } from 'react';
import { useNavigate } from 'react-router';

import { Layer, Swatch } from '../../components/Layer';
import { Picker } from '../../components/Menu';
import { LoadFailed, NothingYet, Title } from '../../components/Page';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { CURRENCIES, clamp, percent, plural, sum } from '../../lib/format';
import { STYLES, textOn, texture, wobble } from '../../lib/layers';
import { linear, useAnimated, useSize, useWindowWidth } from '../../lib/motion';
import { useFilters } from '../../lib/useFilters';
import { usePanels } from '../../panels/usePanels';
import InsightTabs from './InsightTabs';

const RANGES = [
  { value: '30', text: 'last 30 days' },
  { value: '84', text: 'last 12 weeks' },
  { value: '364', text: 'last 12 months' },
  { value: 'all', text: 'all time' },
];
const GROUPS = [
  { value: 'category', text: 'categories' },
  { value: 'product', text: 'top products' },
  { value: 'customer', text: 'top customers' },
];

/** Categories that share the last style are shown as one. */
function group(categories, groupBy) {
  if (groupBy !== 'category') return categories.map((c) => ({ ...c, ids: [c.id] }));
  const shared = categories.filter((c) => c.style === STYLES - 1);
  if (shared.length < 2) return categories.map((c) => ({ ...c, ids: [c.id] }));
  const total = (key) => sum(shared.map((c) => c[key]));
  const rest = {
    id: 'rest',
    ids: shared.map((c) => c.id),
    name: 'Everything else',
    style: STYLES - 1,
    sales: total('sales'),
    known_sales: total('known_sales'),
    profit: total('profit'),
    orders: total('orders'),
  };
  return [
    ...categories.filter((c) => c.style < STYLES - 1).map((c) => ({ ...c, ids: [c.id] })),
    rest,
  ];
}

export default function Performance() {
  const { shop } = useApp();
  const { openPanel } = useUi();
  const [params, set] = useFilters();
  const days = RANGES.find((r) => r.value === params.get('days'))?.value ?? '364';
  const groupBy = GROUPS.find((g) => g.value === params.get('group'))?.value ?? 'category';
  const { data, error } = useData(`/insights/performance?days=${days}&group=${groupBy}`);
  const narrow = useWindowWidth() <= 1000;
  const categories = useMemo(() => group(data?.categories ?? [], groupBy), [data, groupBy]);
  const known = sum(categories.map((c) => c.known_sales));

  if (!data) return error && <LoadFailed error={error} />;
  if (!data.categories.length) {
    return (
      <div className="page">
        <Title>Insights</Title>
        <h1 tabIndex={-1}>Insights</h1>
        <NothingYet title="Nothing to learn from yet" />
      </div>
    );
  }
  const { small, big } = CURRENCIES[shop.currency];
  const kept = percent(sum(categories.map((c) => c.profit)), known);
  const rangeText = RANGES.find((r) => r.value === days).text;
  const groupText = GROUPS.find((g) => g.value === groupBy).text;
  const menu = (label, content) => (e) => openPanel({ kind: 'menu', label, anchor: e.currentTarget, content });

  return (
    <>
      <Title>Performance</Title>
      <div className="insight-head">
        <div>
          <h1 className="arrive" tabIndex={-1}>
            {known ? `You keep ${kept} ${small} of every ${big}` : 'No costs to work with yet'}
          </h1>
          <p className="insight-note arrive late-1">
            Showing{' '}
            <button
              className="underlined"
              style={{ fontWeight: 600 }}
              onClick={menu('Group by', <Picker value={groupBy} options={GROUPS} onPick={(v) => set({ group: v })} />)}
            >
              {groupText}
            </button>{' '}
            over{' '}
            <button
              className="underlined"
              style={{ fontWeight: 600 }}
              onClick={menu('Time range', <Picker value={days} options={RANGES} onPick={(v) => set({ days: v })} />)}
            >
              {rangeText}
            </button>
            .{narrow ? ' The coloured part is profit.' : ' Patterned top is profit, rock below is cost.'}
            {shop.is_sample && ' Demo costs are estimates.'}
          </p>
        </div>
        <InsightTabs />
      </div>
      {known > 0 &&
        (narrow ? <Bars categories={categories} /> : <Columns categories={categories} />)}
      <div className="rock">
        <div className="two-columns">
          <Earners title="Earns the most" products={data.best} />
          <Earners title="Earns the least" products={data.worst} />
        </div>
      </div>
    </>
  );
}

function Earners({ title, products }) {
  const { money } = useApp();
  const panels = usePanels();
  if (!products.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      <ul>
        {products.map((p) => (
          <li key={p.id}>
            <button className="earner-row" onClick={() => panels.product(p.id)}>
              <Swatch style={p.style} />
              <span>{p.name}</span>
              <span className="quiet right">{percent(p.profit, p.sales)}%</span>
              <span className="right bold">{money.short(p.profit)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Bars({ categories }) {
  const { money } = useApp();
  return (
    <div className="profit-bars">
      {categories.map((c, n) => {
        const share = percent(c.profit, c.known_sales);
        return (
          <div className="profit-bar" key={c.id}>
            <div>
              <span className="name">{c.name}</span>
              <span>
                <b>{share}%</b> <span className="quiet">{money.short(c.profit)}</span>
              </span>
            </div>
            <p>
              <i
                style={{ width: `${Math.max(share, 0)}%`, background: texture(c.style), '--n': n }}
              />
            </p>
          </div>
        );
      })}
    </div>
  );
}

const TOP = 14;
const DEEP = 380;
const HEIGHT = 430;
const LEAST_WIDTH = 124;

/** A cut through the shop: a column for each category, profit on top of cost. */
function Columns({ categories }) {
  const [box, { width }] = useSize();
  const [grown] = useAnimated([1], { ms: 1000, from: [0], ease: linear });
  const total = sum(categories.map((c) => c.sales));
  const spare = Math.max(width - LEAST_WIDTH * categories.length, 0);
  let next = 0;

  return (
    <div className="plot columns" ref={box}>
      {width > 0 && (
        <svg height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`}>
          <rect className="rock-fill" y={TOP + 16} width={width} height={HEIGHT} />
          {categories.map((category, n) => {
            const x = next;
            const size = Math.min(LEAST_WIDTH, width / categories.length);
            const own = size + (category.sales / total) * spare;
            next += own;
            const rise = 1 - (1 - clamp(grown * 1.5 - n * 0.1, 0, 1)) ** 3;
            return (
              <Column key={category.id} {...{ category, x, width: own, rise, first: n === 0 }} />
            );
          })}
        </svg>
      )}
    </div>
  );
}

function Column({ category, x, width, rise, first }) {
  const { money } = useApp();
  const navigate = useNavigate();
  const { style, name, profit, known_sales: known, sales, orders, ids } = category;
  const share = Math.max(profit / (known || 1), 0);
  const depth = share * DEEP * rise + 0.01;
  const steps = Array.from({ length: 41 }, (_, i) => x + (width * i) / 40);
  const top = steps.map((at) => [at, TOP + wobble(at)]);
  const flat = Math.min(1, depth / 40);
  const bottom = steps.map((at) => [at, TOP + depth + wobble(at * 1.4, style) * flat]).reverse();
  const text = x + (first ? 44 : 14);
  const visible = clamp(rise * 3 - 2, 0, 1);
  const onRock = { x: text, fill: textOn(style), stroke: `var(--c${style})` };
  const open = () => navigate(`/products?category=${ids.join(',')}`);

  return (
    <g className="column" onClick={open}>
      <rect className="rock-fill" x={x} y={TOP + 20} width={width + 0.6} height={HEIGHT} />
      <path className="column-edge" d={`M${x} ${TOP + depth}V${HEIGHT - 30}`} />
      <Layer d={`M${top.join('L')}L${bottom.join('L')}Z`} style={style} />
      <g opacity={visible}>
        <text className="column-name" y={TOP + 38} {...onRock}>
          {name.length > 9 && width < 150 ? name.split(' ')[0] : name}
        </text>
        <text className="column-share" y={TOP + Math.max(depth - 18, 72)} {...onRock}>
          {percent(profit, known)}%
        </text>
        <text className="column-profit" x={text} y={TOP + depth + 38}>
          {money.short(profit)} profit
        </text>
        <text className="column-note" x={text} y={TOP + depth + 60}>
          {money.short(sales)} sold
        </text>
        <text className="column-note" x={text} y={TOP + depth + 82}>
          {plural(orders, 'order')}
        </text>
      </g>
    </g>
  );
}
