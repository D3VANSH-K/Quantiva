import { Drawer, Fact } from '../../components/Drawer';
import { Finder, Picker } from '../../components/Menu';
import { LoadFailed, NothingYet, Title } from '../../components/Page';
import RollingNumber from '../../components/RollingNumber';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { count } from '../../lib/format';
import { usePhone } from '../../lib/motion';
import { useFilters } from '../../lib/useFilters';
import { usePanels } from '../../panels/usePanels';
import ForecastChart from './ForecastChart';
import InsightTabs from './InsightTabs';

const LENGTHS = [
  { value: 7, text: '7 days' },
  { value: 14, text: '14 days' },
  { value: 30, text: '30 days' },
  { value: 84, text: '12 weeks' },
  { value: 365, text: '12 months' },
];
const GRANULARITIES = [
  { value: 'day', text: 'day' },
  { value: 'week', text: 'week' },
  { value: 'month', text: 'month' },
  { value: 'year', text: 'year' },
];
const METRICS = [
  { value: 'units', text: 'units' },
  { value: 'revenue', text: 'revenue' },
];

export default function Forecast() {
  const { data: products, error } = useData('/products');
  const { data: customers = [] } = useData('/customers');
  const [params, set] = useFilters();
  const items = products?.items ?? [];
  const categories = products?.categories ?? [];
  const scope = params.get('scope') || 'shop';
  const metric = params.get('metric') === 'revenue' ? 'revenue' : 'units';
  const days = LENGTHS.find((l) => l.value === Number(params.get('days')))?.value ?? 14;
  const granularity =
    GRANULARITIES.find((g) => g.value === params.get('by'))?.value ??
    (days > 180 ? 'month' : days > 45 ? 'week' : 'day');
  const targetParam = params.get('target');
  const prodDefault = items.reduce((a, b) => (b.sales > (a?.sales ?? 0) ? b : a), null);

  let apiPath = null;
  if (scope === 'shop') {
    apiPath = `/insights/forecast/all?scope=shop&days=${days}&metric=${metric}&granularity=${granularity}`;
  } else if (scope === 'category') {
    const cat = categories.find((c) => c.id === Number(targetParam)) ?? categories[0];
    if (cat)
      apiPath = `/insights/forecast/${cat.id}?scope=category&days=${days}&metric=${metric}&granularity=${granularity}`;
  } else if (scope === 'customer') {
    const cust = targetParam || customers[0];
    if (cust)
      apiPath = `/insights/forecast/${encodeURIComponent(cust)}?scope=customer&days=${days}&metric=${metric}&granularity=${granularity}`;
  } else {
    const prod = items.find((p) => p.id === Number(targetParam)) ?? prodDefault;
    if (prod)
      apiPath = `/insights/forecast/${prod.id}?scope=product&days=${days}&metric=${metric}&granularity=${granularity}`;
  }

  const forecast = useData(products ? apiPath : null);
  const failed = error ?? forecast.error;

  if (products && !items.length) {
    return (
      <div className="page">
        <Title>Forecast</Title>
        <h1 tabIndex={-1}>Insights</h1>
        <NothingYet title="Nothing to forecast yet" />
      </div>
    );
  }
  if (!forecast.data) return failed && <LoadFailed error={failed} />;
  return (
    <Guess
      data={forecast.data}
      items={items}
      categories={categories}
      customers={customers}
      scope={scope}
      metric={metric}
      days={days}
      granularity={granularity}
      set={set}
    />
  );
}

function Guess({ data, items, categories, customers, scope, metric, days, granularity, set }) {
  const { money } = useApp();
  const { openPanel } = useUi();
  const phone = usePhone();
  const { expected, low, high } = data;
  const subject = data.target || data.product;
  const fmt = metric === 'revenue' ? money.rough : (n) => count(Math.round(n));
  const menu = (label, content) => (event) =>
    openPanel({ kind: 'menu', label, anchor: event.currentTarget, content });

  const options = [
    {
      key: 'shop',
      scope: 'shop',
      id: 'all',
      text: 'all products (whole shop)',
      note: 'Best overall accuracy',
    },
    ...categories.map((c) => ({
      key: `cat-${c.id}`,
      scope: 'category',
      id: String(c.id),
      text: `${c.name} (category)`,
      note: `${count(c.products)} products`,
    })),
    ...customers.slice(0, 20).map((name) => ({
      key: `cust-${name}`,
      scope: 'customer',
      id: name,
      text: `${name} (customer)`,
      note: 'Customer history',
    })),
    ...items
      .filter((p) => p.sales > 0)
      .sort((a, b) => b.sales - a.sales)
      .map((p) => ({ key: `p-${p.id}`, scope: 'product', id: String(p.id), text: p.name })),
  ];

  const chooseTarget = menu(
    'What to forecast',
    <Finder
      placeholder="Shop, category, customer, or product"
      options={options}
      onPick={(opt) => set({ scope: opt.scope, target: opt.scope === 'shop' ? '' : opt.id })}
    />,
  );
  const chooseMetric = menu(
    'Metric',
    <Picker value={metric} options={METRICS} onPick={(value) => set({ metric: value })} />,
  );
  const chooseDays = menu(
    'How long',
    <Picker value={days} options={LENGTHS} onPick={(value) => set({ days: String(value) })} />,
  );
  const chooseGran = menu(
    'Show by',
    <Picker
      value={granularity}
      options={GRANULARITIES.map((g) => ({ value: g.value, text: `By ${g.text}` }))}
      onPick={(value) => set({ by: value })}
    />,
  );

  const scopePhrase =
    scope === 'shop'
      ? 'across the shop'
      : scope === 'category'
        ? `in ${subject.name}`
        : scope === 'customer'
          ? `from ${subject.name}`
          : `of ${subject.name}`;
  const daysLabel = LENGTHS.find((l) => l.value === days)?.text ?? `${days} days`;

  return (
    <>
      <Title>Forecast</Title>
      <div className="insight-head">
        <div>
          <h1 className="sentence arrive" tabIndex={-1}>
            Expect <RollingNumber value={expected} format={fmt} />{' '}
            <button onClick={chooseMetric}>{metric === 'revenue' ? 'in sales' : 'units'}</button>{' '}
            <button onClick={chooseTarget}>{scopePhrase}</button> over the next{' '}
            <button onClick={chooseDays}>{daysLabel}</button>, by{' '}
            <button onClick={chooseGran}>{granularity}</button>.
          </h1>
          <p className="insight-note arrive late-1">
            {low !== null && `Most likely between ${fmt(low)} and ${fmt(high)}. `}
            {scope === 'product' && metric === 'units' && (
              <Enough product={subject} expected={expected} />
            )}
            {data.note && `${data.note} `}
            {!phone && 'Tap an underlined part to change it.'}
          </p>
        </div>
        <InsightTabs />
      </div>
      <ForecastChart data={{ ...data, product: subject, metric, granularity }} />
      <div className="rock forecast-foot">
        <p>
          <span className="bold">How sure is this?</span>{' '}
          <span className="quiet">
            <Trust data={data} fmt={fmt} />
          </span>
        </p>
        <button
          className="bold underlined link-btn"
          onClick={() =>
            openPanel({
              kind: 'drawer',
              label: 'The numbers',
              content: <Numbers data={data} name={subject.name} fmt={fmt} />,
            })
          }
        >
          See the numbers
        </button>
      </div>
    </>
  );
}

function Enough({ product, expected }) {
  const panels = usePanels();
  if (!product || product.stock === null) return null;
  if (product.stock >= expected) return `You have ${count(product.stock)}, so there is enough.`;
  return (
    <>
      You have {count(product.stock)}, so you&rsquo;d run out.{' '}
      <button className="underlined alert" onClick={() => panels.product(product.id)}>
        Add stock
      </button>
      .
    </>
  );
}

function Trust({ data, fmt }) {
  const { shop } = useApp();
  if (data.method === 'zero' || data.method === 'dormant') {
    return data.note;
  }
  if (data.method === 'average') {
    return 'Less than three months of sales history, so this uses a simple daily average for now.';
  }
  const { check, days, accuracy, baseline_accuracy: baseAcc, accuracy_source: source } = data;
  const past = check
    ? `${days} days ago it would have said ${fmt(check.expected)}, and ${fmt(check.sold)} happened. `
    : '';
  let score;
  if (accuracy !== null && source === 'shop_backtest') {
    score = `Backtested directly on your shop's own past sales: ${Math.round(accuracy * 100)}% accuracy (plain 8-week average: ${Math.round(baseAcc * 100)}%).`;
  } else if (accuracy !== null && source === 'sample_holdout') {
    score = `On the sample dataset's unseen test weeks, this averaged ${Math.round(accuracy * 100)}% accuracy (plain average: ${Math.round(baseAcc * 100)}%).`;
  } else if (days <= 30) {
    score =
      'Not enough history in this shop yet to measure backtest accuracy — treat the range as a planning guide.';
  } else {
    score = 'Longer-range projection — use the range as a planning guide.';
  }
  return `${past}${score}${shop.is_sample && data.scope === 'product' ? ' Single wholesale items fluctuate more than shop or category totals.' : ''}`;
}

function Numbers({ data, name, fmt }) {
  const { buckets = [], expected, low, high, days, granularity } = data;
  const recent = buckets.slice(-10).reverse();
  const daysLabel = LENGTHS.find((l) => l.value === days)?.text ?? `${days} days`;
  return (
    <Drawer title="The numbers">
      <p className="numbers-intro quiet">
        {name}, by {granularity}
      </p>
      {recent.map((b) => (
        <Fact key={b.key} name={b.key}>
          {fmt(b.value)}
        </Fact>
      ))}
      <Fact name={`Next ${daysLabel}`}>
        about {fmt(expected)}
        {low !== null && `, ${fmt(low)} to ${fmt(high)}`}
      </Fact>
      {data.accuracy && (
        <Fact name="Unseen test accuracy">
          {Math.round(data.accuracy * 100)}% (plain avg {Math.round(data.baseline_accuracy * 100)}%)
        </Fact>
      )}
    </Drawer>
  );
}
