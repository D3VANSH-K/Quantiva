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
  const menu = (label, content) => (e) =>
    openPanel({ kind: 'menu', label, anchor: e.currentTarget, content });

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
              onClick={menu(
                'Group by',
                <Picker value={groupBy} options={GROUPS} onPick={(v) => set({ group: v })} />,
              )}
            >
              {groupText}
            </button>{' '}
            over{' '}
            <button
              className="underlined"
              style={{ fontWeight: 600 }}
              onClick={menu(
                'Time range',
                <Picker value={days} options={RANGES} onPick={(v) => set({ days: v })} />,
              )}
            >
              {rangeText}
            </button>
            .
            {narrow
              ? ' The coloured part is profit.'
              : ' Patterned top is profit, rock below is cost.'}
            {shop.is_sample && ' Demo costs are estimates.'}
          </p>
        </div>
        <InsightTabs />
      </div>
      {known > 0 &&
        (narrow ? (
          <Bars categories={categories} />
        ) : (
          <Columns categories={categories} groupBy={groupBy} />
        ))}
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
const DEEP = 340;
const BASE_HEIGHT = 440;
const LEAST_WIDTH = 132;

function trimLabel(name, width, first) {
  const pad = first ? 58 : 26;
  const maxChars = Math.max(5, Math.floor((width - pad) / 9.4));
  return name.length > maxChars ? `${name.slice(0, maxChars - 1).trim()}…` : name;
}

/** A cut through the shop: a column per group, profit on top of cost. */
function Columns({ categories, groupBy }) {
  const [box, { width }] = useSize();
  const [grown] = useAnimated([1], { ms: 1000, from: [0], ease: linear });
  const total = sum(categories.map((c) => c.sales)) || 1;
  const spare = Math.max(width - LEAST_WIDTH * categories.length, 0);
  // Compute max height so low-margin columns never clip text at the bottom
  const svgHeight = Math.max(
    BASE_HEIGHT,
    ...categories.map((c) => {
      const share = Math.max(c.profit / (c.known_sales || 1), 0);
      const depth = share * DEEP;
      const shareY = TOP + Math.max(depth - 18, 76);
      const infoY = Math.max(TOP + depth + 40, shareY + 34);
      return infoY + 72;
    }),
  );
  let next = 0;

  return (
    <div className="plot columns" ref={box}>
      {width > 0 && (
        <svg height={svgHeight} viewBox={`0 0 ${width} ${svgHeight}`}>
          <rect className="rock-fill" y={TOP + 16} width={width} height={svgHeight} />
          {categories.map((category, n) => {
            const x = next;
            const size = Math.min(LEAST_WIDTH, width / categories.length);
            const own = size + (category.sales / total) * spare;
            next += own;
            const rise = 1 - (1 - clamp(grown * 1.5 - n * 0.1, 0, 1)) ** 3;
            return (
              <Column
                key={category.id}
                {...{ category, x, width: own, rise, first: n === 0, groupBy, svgHeight }}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
}

function Column({ category, x, width, rise, first, groupBy, svgHeight }) {
  const { money } = useApp();
  const navigate = useNavigate();
  const panels = usePanels();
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
  // Never allow profit/sold/orders to collide with the % label — even at 0–2% margin!
  const shareY = TOP + Math.max(depth - 18, 76);
  const infoY = Math.max(TOP + depth + 40, shareY + 34);
  const label = trimLabel(name, width, first);

  const open = () => {
    if (groupBy === 'category') navigate(`/products?category=${ids.join(',')}`);
    else if (groupBy === 'customer' && name !== 'Walk-in')
      navigate(`/sales?search=${encodeURIComponent(name)}`);
    else if (groupBy === 'product') panels.product(Number(category.id));
  };

  return (
    <g className="column" onClick={open}>
      <title>{`${name}: ${percent(profit, known)}% margin, ${money.short(profit)} profit`}</title>
      <rect className="rock-fill" x={x} y={TOP + 20} width={width + 0.6} height={svgHeight} />
      <path className="column-edge" d={`M${x} ${TOP + depth}V${svgHeight - 24}`} />
      <Layer d={`M${top.join('L')}L${bottom.join('L')}Z`} style={style} />
      <g opacity={visible}>
        <text className="column-name" y={TOP + 38} {...onRock}>
          {label}
        </text>
        <text
          className="column-share"
          y={shareY}
          x={text}
          fill={depth >= 68 ? textOn(style) : 'var(--rockink)'}
          stroke={depth >= 68 ? `var(--c${style})` : 'var(--rock)'}
        >
          {percent(profit, known)}%
        </text>
        <text className="column-profit" x={text} y={infoY}>
          {money.short(profit)} profit
        </text>
        <text className="column-note" x={text} y={infoY + 22}>
          {money.short(sales)} sold
        </text>
        <text className="column-note" x={text} y={infoY + 44}>
          {plural(orders, 'order')}
        </text>
      </g>
    </g>
  );
}
