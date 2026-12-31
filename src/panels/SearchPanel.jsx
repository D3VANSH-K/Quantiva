import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import Icon from '../components/Icon';
import { useClose } from '../components/Panel';
import { useApp, useData } from '../context/data';
import { shortDay } from '../lib/dates';
import { count, customerName } from '../lib/format';
import { isPhone, useSettled } from '../lib/motion';
import { usePanels } from './usePanels';

function Marked({ text, search }) {
  const at = text.toLowerCase().indexOf(search.toLowerCase());
  if (!search || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + search.length)}</mark>
      {text.slice(at + search.length)}
    </>
  );
}

/** Everything that can be found, in groups. Each result is { key, text, hint, icon, run }. */
function useResults(search) {
  const { money, isManager, isAdmin } = useApp();
  const panels = usePanels();
  const navigate = useNavigate();
  const settled = useSettled(search, 140);
  const { data } = useData(settled ? `/search?q=${encodeURIComponent(settled)}` : null);

  const pages = [
    ['/', 'Overview'],
    ['/products', 'Products'],
    ['/sales', 'Sales'],
    ['/insights', 'Insights'],
    ['/assistant', 'Assistant'],
    ['/insights/forecast', 'Forecast'],
    ['/insights/reports', 'Reports'],
    ['/settings', 'Settings'],
    ...(isManager ? [['/settings/data', 'Import a file']] : []),
    ...(isAdmin ? [['/settings/team', 'Team']] : []),
  ];
  const page = ([to, text]) => ({ key: to, text, run: () => navigate(to) });

  if (!search) {
    const actions = [{ key: 'sell', text: 'New sale', icon: 'plus', run: () => panels.newSale() }];
    if (isManager) {
      const run = () => panels.productForm();
      actions.push({ key: 'add', text: 'Add product', icon: 'box', run });
    }
    return [
      { title: 'Do something', results: actions },
      { title: 'Go to', results: pages.slice(0, 5).map(page) },
    ];
  }

  const { products = [], sales = [] } = data ?? {};
  const first = products[0];
  const groups = [
    {
      title: 'Products',
      results: products.map((p) => ({
        key: `p${p.id}`,
        text: p.name,
        hint: `${count(p.stock)} in stock, ${money.exact(p.price)}`,
        run: () => panels.product(p.id),
      })),
    },
    {
      title: 'Sales',
      results: sales.map((s) => ({
        key: `s${s.id}`,
        text: `${customerName(s.customer)}, ${s.number}`,
        hint: `${shortDay(s.date)}, ${money.exact(s.total)}`,
        run: () => panels.sale(s.id),
      })),
    },
    {
      title: 'Do something',
      results: first
        ? [
            {
              key: 'sell-first',
              text: `Sell ${first.name}`,
              icon: 'plus',
              run: () => panels.newSale(first.id),
            },
          ]
        : [],
    },
    {
      title: 'Go to',
      results: pages
        .filter(([, name]) => name.toLowerCase().includes(search.toLowerCase()))
        .slice(0, 3)
        .map(page),
    },
  ];
  return groups.filter((group) => group.results.length);
}

export default function SearchPanel() {
  const close = useClose();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef(null);
  const search = text.trim();
  const groups = useResults(search);
  const all = groups.flatMap((group) => group.results);
  const active = Math.min(at, all.length - 1);

  useEffect(() => {
    list.current.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (result) => {
    close();
    result.run();
  };
  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && all.length) {
      event.preventDefault();
      setAt((active + step + all.length) % all.length);
    }
    if (event.key === 'Enter' && all[active]) {
      event.preventDefault();
      go(all[active]);
    }
  };

  return (
    <>
      <div className="search-bar">
        <Icon name="search" />
        <input
          type="search"
          data-autofocus
          aria-label="Search"
          placeholder={isPhone() ? 'Search' : 'Products, customers, invoices, pages'}
          autoComplete="off"
          maxLength={120}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
        />
        <button className="bold phone-only search-cancel" onClick={() => close()}>
          Cancel
        </button>
        <span className="quiet wide-only search-hint">Esc to close</span>
      </div>
      <div className="search-results" ref={list}>
        {groups.map((group) => (
          <div key={group.title}>
            <p className="group-title">{group.title}</p>
            {group.results.map((result) => (
              <button
                key={result.key}
                className={`option ${result === all[active] && !isPhone() ? 'active' : ''}`}
                onClick={() => go(result)}
              >
                {result.icon && <Icon name={result.icon} />}
                <span>
                  <Marked text={result.text} search={search} />
                </span>
                {result.hint && <span className="hint">{result.hint}</span>}
              </button>
            ))}
          </div>
        ))}
        {!groups.length && (
          <div className="search-empty">
            <p className="bold">Nothing called &ldquo;{search}&rdquo;</p>
            <p className="quiet">Try a product, a customer or an invoice number.</p>
          </div>
        )}
      </div>
    </>
  );
}
