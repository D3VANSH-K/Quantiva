import { useState } from 'react';
import { Link } from 'react-router';

import Icon from '../../components/Icon';
import { Picker } from '../../components/Menu';
import OwnerHint from '../../components/OwnerHint';
import { LoadFailed, NothingYet, Title } from '../../components/Page';
import { useApp, useData } from '../../context/data';
import { useUi } from '../../context/ui';
import { fullDay, monthAndYear } from '../../lib/dates';
import { api } from '../../lib/api';
import { saveFile, toCsv } from '../../lib/files';
import { count, numberWord, percent, plural, sum } from '../../lib/format';
import { useFilters } from '../../lib/useFilters';
import InsightTabs from './InsightTabs';

/**
 * Each report turns the data into a sentence, a few facts and rows of three cells.
 * `csv` holds the same rows with plain numbers.
 */
const REPORTS = {
  stock: {
    title: 'Stock and its value',
    note: 'What you hold and what it cost',
    write({ products, stock, sales, known_sales: known, profit, reorder }, money) {
      const value = sum(stock.categories.map((c) => c.value));
      const missing = stock.without_cost
        ? ` ${plural(stock.without_cost, 'product')} without a cost ${stock.without_cost === 1 ? 'is' : 'are'} left out of the value.`
        : '';
      return {
        lead: `You hold ${money.rough(value)} of stock across ${plural(products, 'product')}.${missing} The figures below cover the last 12 months.`,
        facts: [
          ['Sales', money.short(sales)],
          ['Profit', known ? money.short(profit) : 'Not known'],
          ['Margin', known ? `${percent(profit, known)}%` : 'Not known'],
          ['Running low', count(reorder.length)],
        ],
        rows: stock.categories.map((c) => [c.name, plural(c.units, 'unit'), money.whole(c.value)]),
        csv: [
          ['category', 'units', 'value'],
          ...stock.categories.map((c) => [c.name, c.units, c.value]),
        ],
      };
    },
  },
  reorder: {
    title: 'What to reorder',
    note: 'Everything under its minimum',
    write({ reorder }, money) {
      const cost = sum(reorder.map((p) => p.order * (p.cost ?? 0)));
      const are = reorder.length === 1 ? 'product is' : 'products are';
      return {
        lead: reorder.length
          ? `${numberWord(reorder.length)} ${are} at or under the minimum. Ordering enough for the next 30 days costs about ${money.rough(cost)}.`
          : 'Everything is above its minimum.',
        rows: reorder.map((p) => [p.name, `${count(p.stock)} left`, `order ${count(p.order)}`]),
        csv: [
          ['product', 'stock', 'minimum', 'order'],
          ...reorder.map((p) => [p.name, p.stock, p.minimum, p.order]),
        ],
      };
    },
  },
  sales: {
    title: 'How sales are going',
    note: 'Months, best and slowest',
    write({ months, best, slowest }, money) {
      const top = months.reduce((a, b) => (b.sales > a.sales ? b : a), months[0]);
      const slow = slowest ? `, ${slowest} the least` : '';
      return {
        lead: `${monthAndYear(`${top.month}-01`)} was your best month, with ${money.rough(top.sales)}. ${best ?? 'Nothing'} sells the most${slow}.`,
        rows: months
          .map((m, i) => [
            monthAndYear(`${m.month}-01`) + (i === months.length - 1 ? ' so far' : ''),
            plural(m.orders, 'sale'),
            money.whole(m.sales),
          ])
          .reverse(),
        csv: [['month', 'sales', 'amount'], ...months.map((m) => [m.month, m.orders, m.sales])],
      };
    },
  },
  products: {
    title: 'Best and worst products',
    note: 'By what they earn',
    write({ best_products: best, worst_products: worst }, money) {
      const all = [...best, ...worst];
      return {
        lead: best.length
          ? `${best[0].name} earned the most in the last 12 months, ${money.whole(best[0].profit)}.`
          : "The cost of your products isn't known yet, so neither is what they earn.",
        rows: all.map((p) => [p.name, `${money.whole(p.sales)} sold`, money.whole(p.profit)]),
        csv: [['product', 'sales', 'profit'], ...all.map((p) => [p.name, p.sales, p.profit])],
      };
    },
  },
  customers: {
    title: 'Biggest customers',
    note: 'Who buys the most',
    write({ customers }, money) {
      return {
        lead: customers.length
          ? `${customers[0].name} bought the most in the last 12 months, ${money.whole(customers[0].sales)}.`
          : 'No sale in the last 12 months has a customer on it.',
        rows: customers.map((c) => [c.name, plural(c.orders, 'sale'), money.whole(c.sales)]),
        csv: [
          ['customer', 'sales', 'amount'],
          ...customers.map((c) => [c.name, c.orders, c.sales]),
        ],
      };
    },
  },
};

const ESTIMATED = new Set(['stock', 'reorder', 'products']);

export default function Reports() {
  const { shop } = useApp();
  const { data, error } = useData('/insights/reports');
  const { openPanel } = useUi();
  const [params, set] = useFilters();
  const name = params.get('report') in REPORTS ? params.get('report') : 'stock';
  const empty = shop.sales === 0;

  return (
    <div className="page">
      <Title>Reports</Title>
      <div className="page-head report-head">
        <h1 tabIndex={-1}>Reports</h1>
        <InsightTabs />
      </div>
      {!data && error && <LoadFailed error={error} />}
      {empty && <NothingYet title="Nothing to report yet" />}
      {data && !empty && (
        <div className="report-layout">
          <nav className="wide-only" aria-label="Reports">
            {Object.entries(REPORTS).map(([key, report]) => (
              <Link
                key={key}
                to={`?report=${key}`}
                replace
                aria-current={key === name ? 'page' : undefined}
              >
                <span className="name">{report.title}</span>
                <small className="quiet">{report.note}</small>
              </Link>
            ))}
          </nav>
          <button
            className="pill phone-only report-pick"
            aria-haspopup="menu"
            onClick={(event) =>
              openPanel({
                kind: 'menu',
                label: 'Report',
                anchor: event.currentTarget,
                content: (
                  <Picker
                    value={name}
                    options={Object.entries(REPORTS).map(([value, r]) => ({
                      value,
                      text: r.title,
                      note: r.note,
                    }))}
                    onPick={(report) => set({ report })}
                  />
                ),
              })
            }
          >
            {REPORTS[name].title}
            <Icon name="down" />
          </button>
          <Paper key={name} report={REPORTS[name]} name={name} data={data} />
        </div>
      )}
    </div>
  );
}

function Paper({ report, name, data }) {
  const { money, shop, isAdmin } = useApp();
  const { print, say } = useUi();
  const { lead, facts, rows, csv } = report.write(data, money);
  const [summary, setSummary] = useState(null);
  const summarise = async () => {
    setSummary('waiting');
    try {
      setSummary(await api.post(`/insights/reports/${name}/summary`));
    } catch (error) {
      setSummary(null);
      say(error.message);
    }
  };
  const body = (
    <>
      <p className="lead">
        {lead}
        {shop.is_sample &&
          ESTIMATED.has(name) &&
          ' Stock and costs in the sample shop are estimates.'}
      </p>
      {summary?.findings && <Summary summary={summary} />}
      {facts && (
        <div className="facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <span className="quiet">{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}
      {rows.map(([label, middle, end]) => (
        <div className="paper-row" key={label}>
          <span className="name">{label}</span>
          <span className="quiet right">{middle}</span>
          <span className="right bold">{end}</span>
        </div>
      ))}
    </>
  );
  const heading = (
    <div>
      <h2>{report.title}</h2>
      <p className="quiet">
        {shop.name}, {fullDay(data.date)}
      </p>
    </div>
  );

  return (
    <div className="paper arrive">
      <div className="paper-top">
        {heading}
        <div className="paper-buttons">
          {!summary?.findings && (
            <button className="btn-line" disabled={summary === 'waiting'} onClick={summarise}>
              {summary === 'waiting' ? 'Summing up' : 'Sum it up'}
            </button>
          )}
          {name === 'reorder' && data.reorder.length > 0 && (
            <button
              className="btn-line"
              onClick={async () => {
                const lines = [
                  `Reorder list — ${shop.name} (${fullDay(data.date)})`,
                  '',
                  ...data.reorder.map(
                    (p) =>
                      `- ${p.name}: order ${count(p.order)} (${count(p.stock)} left, min ${count(p.minimum)})`,
                  ),
                ].join('\n');
                try {
                  await navigator.clipboard.writeText(lines);
                  say('Reorder list copied — ready for WhatsApp or email.');
                } catch {
                  say("Couldn't copy automatically. Try Download CSV.");
                }
              }}
            >
              Copy list
            </button>
          )}
          <button
            className="btn-line"
            onClick={() =>
              print(
                <>
                  {heading}
                  {body}
                </>,
              )
            }
          >
            Print
          </button>
          <button
            className="btn-line"
            onClick={() => {
              saveFile(`${name}-report.csv`, toCsv(csv));
              say(
                <>
                  <b>{name}-report.csv</b> saved.
                </>,
              );
            }}
          >
            Download CSV
          </button>
        </div>
      </div>
      {data.gemini && !summary && (
        <p className="quiet">
          Sum it up uses your own Gemini key to phrase the summary — without customer names.
        </p>
      )}
      {!data.gemini && !summary && isAdmin && (
        <OwnerHint id="reports-gemini">
          Tip: Add your own free Gemini key in{' '}
          <Link to="/settings" className="underlined" style={{ fontWeight: 600 }}>
            Settings
          </Link>{' '}
          to turn report bullets into short executive paragraphs (numbers stay verified from your
          records).
        </OwnerHint>
      )}
      {body}
    </div>
  );
}

/** What stands out and what to do next. The text is there only if Gemini wrote one. */
function Summary({ summary: { text, findings, actions } }) {
  return (
    <div className="report-summary arrive">
      {text && <p>{text}</p>}
      <h3>What stands out</h3>
      <ul>
        {findings.map((finding) => (
          <li key={finding}>{finding}</li>
        ))}
      </ul>
      {actions.length > 0 && <h3>What to do</h3>}
      <ul>
        {actions.map((action) => (
          <li key={action}>{action}</li>
        ))}
      </ul>
      <p className="quiet">
        {text ? 'Gemini wrote the text from the points under it.' : 'Worked out from your records.'}{' '}
        Look it over before you order.
      </p>
    </div>
  );
}
