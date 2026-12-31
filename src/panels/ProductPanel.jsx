import { useState } from 'react';

import { Drawer, Fact } from '../components/Drawer';
import Icon from '../components/Icon';
import { LoadFailed } from '../components/Page';
import RollingNumber from '../components/RollingNumber';
import { useApp, useData } from '../context/data';
import { shortDay } from '../lib/dates';
import { clamp, count, customerName } from '../lib/format';
import { usePanels } from './usePanels';
import { useProductActions } from './useProductActions';

const MOST = 9_999_999;
const TRENDS = {
  rising: ', picking up',
  slowing: ', slowing down',
  steady: ', holding steady',
};

export default function ProductPanel({ id }) {
  const { data: product, error } = useData(`/products/${id}`);
  const { money, isManager } = useApp();
  const panels = usePanels();
  const { remove } = useProductActions();

  if (!product) return <Drawer title="Product">{error && <LoadFailed error={error} />}</Drawer>;

  const facts = [
    ['Next 30 days', `about ${count(product.expected_30_days)}${TRENDS[product.trend] ?? ''}`],
    ['Price', money.exact(product.price)],
    ['Cost', product.cost === null ? 'Not known' : money.exact(product.cost)],
    ['Category', product.category],
    ['Supplier', product.supplier || 'None'],
    ['SKU', product.sku],
  ];
  return (
    <Drawer
      title={product.name}
      footClass="drawer-links"
      foot={
        <>
          <button className="bold text-btn" onClick={() => panels.newSale(product.id)}>
            Sell this
          </button>
          {isManager && (
            <>
              <button className="bold text-btn" onClick={() => panels.productForm(product)}>
                Edit
              </button>
              <button className="alert push" onClick={() => remove(product)}>
                Delete
              </button>
            </>
          )}
        </>
      }
    >
      <p className="stock-line">
        <span className={product.low ? 'alert' : 'bold'}>
          {product.stock ? (
            <>
              <RollingNumber value={product.stock} format={(n) => count(Math.round(n))} /> left.
            </>
          ) : (
            'None left.'
          )}
        </span>{' '}
        The minimum is {count(product.minimum)}.
      </p>
      <StockEditor product={product} />
      <div className="facts-list">
        {facts.map(([name, value]) => (
          <Fact key={name} name={name}>
            {value}
          </Fact>
        ))}
      </div>
      {product.recent_sales.length > 0 ? (
        <>
          <p className="list-title">Last sold</p>
          {product.recent_sales.map((sale) => (
            <button key={sale.id} className="fact fact-link" onClick={() => panels.sale(sale.id)}>
              <span>
                {customerName(sale.customer)}
                {sale.quantity > 1 && <span className="quiet"> × {count(sale.quantity)}</span>}
              </span>
              <span className="quiet">{shortDay(sale.date)}</span>
            </button>
          ))}
        </>
      ) : (
        <p className="list-title">Not sold yet.</p>
      )}
      {product.stock_changes.length > 0 && (
        <>
          <p className="list-title">Stock changes</p>
          {product.stock_changes.map((change) => (
            <div key={change.at} className="fact">
              <span>
                {change.change > 0 ? '+' : '−'}
                {count(Math.abs(change.change))} <span className="quiet">{change.reason}</span>
              </span>
              <span className="quiet">
                {change.by}, {shortDay(change.at.slice(0, 10))}
              </span>
            </div>
          ))}
        </>
      )}
    </Drawer>
  );
}

const MODES = {
  add: { button: 'Add to stock', link: 'Add stock' },
  take: { button: 'Take out', link: 'Take out' },
  count: { button: 'Save the count', link: 'Correct the count' },
};

function StockEditor({ product }) {
  const { changeStock } = useProductActions();
  const [mode, setMode] = useState('add');
  const start = { add: product.low ? product.reorder : 10, take: 1, count: product.stock };
  const [amount, setAmount] = useState(start.add);
  const [saving, setSaving] = useState(false);

  const after = { add: product.stock + amount, take: product.stock - amount, count: amount }[mode];
  const change = (next) => setAmount(clamp(next || 0, 0, MOST));
  let note = `${count(Math.max(after, 0))} after this.`;
  if (after < 0) note = `You only have ${count(product.stock)}.`;
  else if (mode === 'count') note = 'How many are really on the shelf?';

  const save = async () => {
    setSaving(true);
    const body = { add: { change: amount }, take: { change: -amount }, count: { count: amount } };
    const saved = await changeStock(product, body[mode]);
    setSaving(false);
    if (saved) {
      setMode('add');
      setAmount(10);
    }
  };

  return (
    <>
      <div className="stock-editor">
        <span className="stepper pill">
          <button
            className="round-btn small"
            aria-label="Less"
            disabled={amount < 1}
            onClick={() => change(amount - 1)}
          >
            <Icon name="minus" />
          </button>
          <input
            inputMode="numeric"
            aria-label="Quantity"
            value={amount}
            onFocus={(event) => event.target.select()}
            onChange={(event) => change(parseInt(event.target.value, 10))}
          />
          <button className="round-btn small" aria-label="More" onClick={() => change(amount + 1)}>
            <Icon name="plus" />
          </button>
        </span>
        <button
          className="btn-main grow"
          disabled={saving || after < 0 || (mode !== 'count' && amount < 1)}
          onClick={save}
        >
          {MODES[mode].button}
        </button>
      </div>
      <p className="stock-note quiet">
        {note}{' '}
        {Object.keys(MODES)
          .filter((other) => other !== mode)
          .map((other, i) => (
            <span key={other}>
              {i > 0 && ' or '}
              <button
                className="underlined text-btn"
                onClick={() => {
                  setMode(other);
                  setAmount(start[other]);
                }}
              >
                {MODES[other].link}
              </button>
            </span>
          ))}
      </p>
    </>
  );
}
