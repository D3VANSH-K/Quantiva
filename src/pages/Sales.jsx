import { useCallback, useEffect, useRef, useState } from 'react';

import Icon from '../components/Icon';
import { LoadFailed, NothingYet, Title } from '../components/Page';
import SearchField from '../components/SearchField';
import { useApp } from '../context/data';
import { useUi } from '../context/ui';
import { api, query } from '../lib/api';
import { longDay, rangeText } from '../lib/dates';
import { saveFile } from '../lib/files';
import { count, customerName, plural } from '../lib/format';
import { usePhone, useSettled } from '../lib/motion';
import { useFilters } from '../lib/useFilters';
import DatePicker from '../panels/DatePicker';
import { usePanels } from '../panels/usePanels';

/** Sales that match, loaded a page at a time. */
function useSales(filters) {
  const { version } = useApp();
  const search = query(filters);
  const [state, setState] = useState({ items: [], days: {} });
  const request = useRef(0);

  const load = useCallback(
    async (skip) => {
      request.current += 1;
      const mine = request.current;
      try {
        const page = await api.get(`/sales${query({ ...filters, skip })}`);
        if (mine !== request.current) return;
        setState((old) => ({
          ...page,
          items: skip ? [...old.items, ...page.items] : page.items,
          days: skip ? { ...page.days, ...old.days } : page.days,
        }));
      } catch (error) {
        if (mine === request.current) setState((old) => ({ ...old, error }));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `search` holds every filter
    [search],
  );

  useEffect(() => {
    load(0);
  }, [load, version]);
  return { ...state, more: () => load(state.items.length) };
}

export default function Sales() {
  const { shop, money } = useApp();
  const { openPanel, say } = useUi();
  const phone = usePhone();
  const [params, set] = useFilters();
  const typed = params.get('search') ?? '';
  const filters = {
    search: useSettled(typed).trim(),
    start: params.get('start') ?? '',
    end: params.get('end') ?? '',
    unusual: params.has('unusual'),
  };
  const sales = useSales(filters);
  const filtered = Object.values(filters).some(Boolean);

  const download = async () => {
    try {
      saveFile('sales.csv', await api.download(`/sales.csv${query(filters)}`));
      say(
        <>
          <b>{plural(sales.count, 'sale')}</b> saved to sales.csv.
        </>,
      );
    } catch (error) {
      say(error.message);
    }
  };

  let summary = '';
  if (sales.count !== undefined) {
    const { start, end } = filters;
    const when = start && `${!end || start === end ? ' on ' : ' from '}${rangeText(start, end)}`;
    const what = plural(sales.count, filters.unusual ? 'unusual sale' : 'sale');
    summary = filtered ? `${what}${when}, ${money.rough(sales.total)}.` : `${what} so far.`;
  }

  return (
    <div className="page">
      <Title>Sales</Title>
      <div className="page-head arrive">
        <div>
          <h1 tabIndex={-1}>Sales</h1>
          <p className="subtitle">{summary}&nbsp;</p>
        </div>
        {sales.count > 0 && (
          <button className="btn-line wide-only" onClick={download}>
            Download CSV
          </button>
        )}
      </div>
      {shop.sales === 0 && sales.count === 0 ? (
        <NothingYet title="No sales yet" />
      ) : (
        <>
          <div className="filters arrive late-1">
            <SearchField
              placeholder={phone ? 'Find' : 'Customer, product or invoice'}
              aria-label="Find a sale"
              value={typed}
              maxLength={120}
              onChange={(search) => set({ search })}
            />
            <button
              className={`pill ${filters.start ? 'changed' : ''}`}
              aria-haspopup="dialog"
              onClick={(event) =>
                openPanel({
                  kind: 'menu',
                  label: 'Pick dates',
                  anchor: event.currentTarget,
                  content: <DatePicker filters={filters} onPick={set} />,
                })
              }
            >
              <Icon name="calendar" />
              {rangeText(filters.start, filters.end)}
              <span className="wide-only">
                <Icon name="down" />
              </span>
            </button>
            <button
              className={`pill push ${phone ? 'icon-only' : ''} ${filters.unusual ? 'on' : ''}`}
              aria-pressed={filters.unusual}
              aria-label="Unusual only"
              onClick={() => set({ unusual: filters.unusual ? '' : '1' })}
            >
              {phone ? 'Unusual' : 'Unusual only'}
            </button>
          </div>
          {sales.error && !sales.items.length && <LoadFailed error={sales.error} />}
          <SaleList sales={sales} unusual={filters.unusual} />
          {sales.count === 0 && (
            <div className="nothing">
              <h2>No sales here</h2>
              <p className="quiet">
                {typed ? `Nothing matches "${typed}".` : 'Nothing was sold on those days.'}
              </p>
              <button
                className="btn-line"
                onClick={() => set({ search: '', start: '', end: '', unusual: '' })}
              >
                Show every sale
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function SaleList({ sales, unusual }) {
  const { money } = useApp();
  const days = Object.groupBy(sales.items, (sale) => sale.date);
  return (
    <div className="arrive late-2">
      {Object.entries(days).map(([day, items]) => (
        <section key={day}>
          <div className="day-head">
            <span className="day-name">{longDay(day)}</span>
            <span className="quiet">
              {plural(sales.days[day].count, 'sale')}, {money.whole(sales.days[day].total)}
            </span>
          </div>
          {items.map((sale) => (
            <SaleRow key={sale.id} sale={sale} explain={unusual} />
          ))}
        </section>
      ))}
      {sales.items.length < sales.count && (
        <ShowMore key={sales.items.length} onMore={sales.more} />
      )}
    </div>
  );
}

function SaleRow({ sale, explain }) {
  const { money } = useApp();
  const panels = usePanels();
  const reason = explain && sale.unusual && <span className="alert">{sale.unusual}</span>;
  return (
    <div className="row sale-row clickable" onClick={() => panels.sale(sale.id)}>
      <span>
        <button className="name">{sale.product}</button>
        <span className="quiet">
          {sale.quantity > 1 && ` ×\u00a0${count(sale.quantity)}`}
          {sale.others > 0 && <span className="wide-only"> and {count(sale.others)} more</span>}
        </span>
        <small className="phone-only">
          {reason || customerName(sale.customer)}
          {!reason && sale.others > 0 && `, ${count(sale.others)} more in this sale`}
        </small>
      </span>
      <span className="quiet wide-only">
        {customerName(sale.customer)}
        {reason && <small>{reason}</small>}
      </span>
      <span className="right name">{money.exact(sale.total)}</span>
    </div>
  );
}

/** Loads the next page when it comes into view, or when pressed. */
function ShowMore({ onMore }) {
  const button = useRef(null);
  const more = useRef(onMore);
  useEffect(() => {
    more.current = onMore;
  });
  useEffect(() => {
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        more.current();
      },
      { rootMargin: '400px' },
    );
    watcher.observe(button.current);
    return () => watcher.disconnect();
  }, []);
  return (
    <button className="btn-line show-more" ref={button} onClick={onMore}>
      Show more
    </button>
  );
}
